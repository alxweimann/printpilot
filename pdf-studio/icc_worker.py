"""Subprocess entry point for untrusted ICC parsing and color calculations."""
import argparse
import json
from pathlib import Path
from color_engine import ProfileStore, read_profile, convert


def main():
    p=argparse.ArgumentParser();p.add_argument('root');p.add_argument('operation',choices=('list','import','convert'));p.add_argument('file',nargs='?');args=p.parse_args()
    try:
        store=ProfileStore(args.root)
        if args.operation=='list':result=store.list()
        elif args.operation=='import':result=store.import_profile(read_profile(args.file))
        else:
            request=json.loads(Path(args.file).read_text());required={'source','destination','values'};optional={'intent','black_point_compensation','preserve_black','tac_limit'}
            if not isinstance(request,dict) or not required<=set(request) or set(request)-required-optional:raise ValueError('invalid color request')
            result=convert(store.get(request.pop('source')),store.get(request.pop('destination')),request.pop('values'),**request)
        print(json.dumps(result,allow_nan=False))
    except (OSError,ValueError,TypeError,AttributeError) as exc:p.exit(2,f'ICC operation failed: {exc}\n')

if __name__=='__main__':main()
