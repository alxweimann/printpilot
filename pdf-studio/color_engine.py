"""Local 16-bit ICC color transforms through LittleCMS 2. No PDF mutation."""
import argparse
import ctypes as C
import ctypes.util
import hashlib
import json
import os
import tempfile
import re
import struct
from contextlib import contextmanager
from pathlib import Path
from math import isfinite

MAX_ICC_BYTES=16*1024*1024
MAX_PROFILES=128
CHANNELS={'RGB ':3,'CMYK':4,'GRAY':1}
INTENTS={'perceptual':0,'relative':1,'saturation':2,'absolute':3}
BPC=0x2000


class ColorError(ValueError):
    pass


def _lcms():
    name=ctypes.util.find_library('lcms2')
    if not name: raise ColorError('LittleCMS 2 is not installed')
    lib=C.CDLL(name)
    def bind(name, result, *args):
        fn=getattr(lib,name);fn.restype=result;fn.argtypes=list(args)
    ptr=C.c_void_p;u32=C.c_uint32
    bind('cmsOpenProfileFromMem',ptr,ptr,u32)
    bind('cmsCloseProfile',C.c_int,ptr)
    bind('cmsGetProfileInfoASCII',u32,ptr,C.c_int,C.c_char_p,C.c_char_p,ptr,u32)
    bind('cmsFormatterForColorspaceOfProfile',u32,ptr,u32,C.c_int)
    bind('cmsIsIntentSupported',C.c_int,ptr,u32,u32)
    bind('cmsCreateTransform',ptr,ptr,u32,ptr,u32,u32,u32)
    bind('cmsDoTransform',None,ptr,ptr,ptr,u32)
    bind('cmsDeleteTransform',None,ptr)
    bind('cmsGetEncodedCMMversion',u32)
    return lib


def _header(data):
    if not isinstance(data,bytes) or not 132<=len(data)<=MAX_ICC_BYTES: raise ColorError('invalid ICC size')
    size=struct.unpack_from('>I',data)[0]
    if size!=len(data) or data[36:40]!=b'acsp': raise ColorError('invalid ICC header or declared size')
    version=data[8];minor=data[9]>>4;bugfix=data[9]&15
    if version not in (2,4): raise ColorError('only ICC v2 and v4 profiles are supported')
    text=lambda a,b:data[a:b].decode('ascii','replace')
    count=struct.unpack_from('>I',data,128)[0]
    if count>4096 or 132+12*count>len(data): raise ColorError('invalid ICC tag table')
    tags=[];seen=set()
    for i in range(count):
        offset=132+i*12;tag=text(offset,offset+4);start,length=struct.unpack_from('>II',data,offset+4)
        if tag in seen or start<132+12*count or start%4 or length<8 or start+length>len(data): raise ColorError('invalid ICC tag bounds')
        seen.add(tag);tags.append(tag)
    return {'sha256':hashlib.sha256(data).hexdigest(),'size_bytes':size,'icc_version':f'{version}.{minor}.{bugfix}','device_class':text(12,16),'color_space':text(16,20),'pcs':text(20,24),'tags':tags}


@contextmanager
def opened(data,lib):
    header=_header(data)
    buffer=C.create_string_buffer(data)
    handle=lib.cmsOpenProfileFromMem(buffer,len(data))
    if not handle: raise ColorError('LittleCMS rejected ICC profile')
    try: yield handle,header
    finally: lib.cmsCloseProfile(handle)


def describe(data):
    lib=_lcms()
    with opened(data,lib) as (handle,header):
        size=lib.cmsGetProfileInfoASCII(handle,0,b'en',b'US',None,0)
        description=''
        if 0<size<=65536:
            buffer=C.create_string_buffer(size)
            if lib.cmsGetProfileInfoASCII(handle,0,b'en',b'US',buffer,size): description=buffer.value.decode('utf-8','replace')
        header['description']=description or 'ICC profile (no English description)'
        header['intent_support']={name:{'input':bool(lib.cmsIsIntentSupported(handle,intent,0)),'output':bool(lib.cmsIsIntentSupported(handle,intent,1))} for name,intent in INTENTS.items()}
        return header


def read_profile(path):
    with Path(path).open('rb') as stream: data=stream.read(MAX_ICC_BYTES+1)
    if len(data)>MAX_ICC_BYTES: raise ColorError('ICC profile exceeds size limit')
    return data


class ProfileStore:
    """User-imported files only. Exact hash is storage identity; display names are not trusted."""
    def __init__(self,root): self.root=Path(root)
    def import_profile(self,data):
        info=describe(data);self.root.mkdir(mode=0o700,parents=True,exist_ok=True)
        path=self.root/(info['sha256']+'.icc')
        if not path.exists():
            if len(list(self.root.glob('*.icc')))>=MAX_PROFILES: raise ColorError('profile store limit reached')
            with tempfile.NamedTemporaryFile(dir=self.root,prefix='.import-',delete=False) as stream:
                pending=Path(stream.name);stream.write(data)
            try:
                try: os.link(pending,path)
                except FileExistsError: pass
            finally: pending.unlink(missing_ok=True)
        if read_profile(path)!=data: raise ColorError('stored profile bytes do not match identity')
        return info
    def get(self,identity):
        if not isinstance(identity,str) or not re.fullmatch('[a-f0-9]{64}',identity): raise ColorError('invalid ICC identity')
        data=read_profile(self.root/(identity+'.icc'))
        if hashlib.sha256(data).hexdigest()!=identity: raise ColorError('stored ICC profile hash mismatch')
        return data
    def list(self):
        results=[]
        for path in sorted(self.root.glob('*.icc')):
            try: results.append(describe(self.get(path.stem)))
            except (OSError,ValueError): continue
        return results


def values_percent(values,count):
    if not isinstance(values,(list,tuple)) or len(values)!=count: raise ColorError('wrong channel count')
    if any(isinstance(v,bool) or not isinstance(v,(int,float)) or not 0<=v<=100 or not isfinite(v) for v in values): raise ColorError('channels must be finite percentages 0–100')
    return list(values)


def nominal_tac(values):
    return sum(values_percent(values,4))


def convert(source,destination,values,*,intent='relative',black_point_compensation=True,preserve_black=True,tac_limit=None):
    return convert_many(source,destination,[values],intent=intent,black_point_compensation=black_point_compensation,
                        preserve_black=preserve_black,tac_limit=tac_limit)[0]


def convert_many(source,destination,swatches,*,intent='relative',black_point_compensation=True,preserve_black=True,tac_limit=None):
    """16-bit swatch conversion with a shared transform; optional explicit pure-K exception.
    No arbitrary ink scaling: a limit is a warning, not a gamut-safe correction.
    """
    if intent not in INTENTS or type(black_point_compensation) is not bool or type(preserve_black) is not bool: raise ColorError('invalid conversion settings')
    if tac_limit is not None and (isinstance(tac_limit,bool) or not isinstance(tac_limit,(int,float)) or not 0<=tac_limit<=400 or not isfinite(tac_limit)): raise ColorError('invalid TAC limit')
    lib=_lcms()
    with opened(source,lib) as (src,sh),opened(destination,lib) as (dst,dh):
        space=sh['color_space'];channels=CHANNELS.get(space)
        if channels is None or sh['device_class'] not in ('scnr','mntr','prtr','spac') or sh['pcs'] not in ('XYZ ','Lab '): raise ColorError('unsupported source profile class or color space')
        if dh['color_space']!='CMYK' or dh['device_class']!='prtr' or dh['pcs'] not in ('XYZ ','Lab '): raise ColorError('target must be CMYK printer/output ICC profile')
        if not isinstance(swatches,(list,tuple)) or len(swatches)>10000:raise ColorError('invalid swatch batch')
        samples=[values_percent(v,channels) for v in swatches]
        rendering_intent=INTENTS[intent]
        if not lib.cmsIsIntentSupported(src,rendering_intent,0) or not lib.cmsIsIntentSupported(dst,rendering_intent,1): raise ColorError('requested rendering intent is not supported by the ICC profiles')
        src_format=lib.cmsFormatterForColorspaceOfProfile(src,2,0);dst_format=lib.cmsFormatterForColorspaceOfProfile(dst,2,0)
        if not src_format or not dst_format: raise ColorError('unsupported ICC pixel formatter')
        # Format is interleaved unsigned 16-bit. Always build the transform, even
        # if a pure-black exception below deliberately bypasses its result.
        transform=lib.cmsCreateTransform(src,src_format,dst,dst_format,rendering_intent,BPC if black_point_compensation else 0)
        if not transform: raise ColorError('LittleCMS could not construct transform')
        results=[]
        try:
            for values in samples:
                inp=(C.c_uint16*channels)(*(round(v*65535/100) for v in values))
                out=(C.c_uint16*4)()
                lib.cmsDoTransform(transform,inp,out,1)
                converted=[v*100/65535 for v in out]
                mode='icc'
                if preserve_black and space=='CMYK' and values[:3]==[0,0,0]: converted=[0,0,0,values[3]];mode='preserve_pure_k'
                elif preserve_black and space=='RGB ' and values==[0,0,0]: converted=[0,0,0,100];mode='rgb_black_to_pure_k'
                tac=nominal_tac(converted)
                results.append({'source_sha256':sh['sha256'],'destination_sha256':dh['sha256'],'source_space':space.strip(),'input_percent':values,'output_cmyk_percent':[round(v,5) for v in converted],'nominal_tac_percent':round(tac,5),'tac_limit':tac_limit,'exceeds_tac_limit':None if tac_limit is None else tac>tac_limit,'conversion_mode':mode,'intent':intent,'black_point_compensation':black_point_compensation,'production_approved':False,'lcms_version_encoded':lib.cmsGetEncodedCMMversion()})
        finally: lib.cmsDeleteTransform(transform)
        return results


def main():
    parser=argparse.ArgumentParser(description='PrintPilot PDF Studio — ICC color engine')
    sub=parser.add_subparsers(dest='command',required=True)
    info=sub.add_parser('describe');info.add_argument('icc')
    trans=sub.add_parser('convert');trans.add_argument('source');trans.add_argument('destination');trans.add_argument('values',type=float,nargs='+');trans.add_argument('--intent',choices=INTENTS,default='relative');trans.add_argument('--no-bpc',action='store_true');trans.add_argument('--no-preserve-black',action='store_true');trans.add_argument('--tac-limit',type=float)
    args=parser.parse_args()
    try:
        result=describe(read_profile(args.icc)) if args.command=='describe' else convert(read_profile(args.source),read_profile(args.destination),args.values,intent=args.intent,black_point_compensation=not args.no_bpc,preserve_black=not args.no_preserve_black,tac_limit=args.tac_limit)
        print(json.dumps(result,indent=2))
    except (OSError,ValueError,TypeError,AttributeError) as exc: parser.exit(2,f'Color engine: {exc}\n')


if __name__=='__main__': main()


def convert_rgb_pixels(source,destination,pixels,*,intent='relative',black_point_compensation=True):
    """Interleaved 8-bit RGB -> CMYK raster transform; no black-pixel override."""
    if not isinstance(pixels,bytes) or not pixels or len(pixels)%3 or len(pixels)//3>20_000_000: raise ColorError('invalid or oversized RGB raster')
    if intent not in INTENTS or type(black_point_compensation) is not bool: raise ColorError('invalid raster conversion settings')
    lib=_lcms();ri=INTENTS[intent]
    with opened(source,lib) as (src,sh),opened(destination,lib) as (dst,dh):
        if sh['color_space']!='RGB ' or sh['device_class'] not in ('scnr','mntr','spac') or dh['color_space']!='CMYK' or dh['device_class']!='prtr':raise ColorError('RGB source and CMYK printer profile required')
        if not lib.cmsIsIntentSupported(src,ri,0) or not lib.cmsIsIntentSupported(dst,ri,1):raise ColorError('unsupported rendering intent')
        input_format=lib.cmsFormatterForColorspaceOfProfile(src,1,0);output_format=lib.cmsFormatterForColorspaceOfProfile(dst,1,0)
        transform=lib.cmsCreateTransform(src,input_format,dst,output_format,ri,BPC if black_point_compensation else 0)
        if not transform:raise ColorError('could not construct image transform')
        try:
            count=len(pixels)//3;inp=C.create_string_buffer(pixels,len(pixels));out=C.create_string_buffer(count*4)
            lib.cmsDoTransform(transform,inp,out,count);return out.raw
        finally:lib.cmsDeleteTransform(transform)
