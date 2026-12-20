"""Validated user-overridable print profiles. These are shop defaults, not standards."""
from copy import deepcopy
from math import isfinite

DEFAULTS = {
    'offset': {'label': 'Offsetdruck', 'bleed_mm': 3, 'image_ppi': 300, 'mono_ppi': 600, 'rgb_level': 'warning'},
    'digital': {'label': 'Digitaldruck', 'bleed_mm': 3, 'image_ppi': 250, 'mono_ppi': 600, 'rgb_level': 'info'},
}
LEVELS = ('info', 'warning', 'error')
DEFAULT_LEVELS = {'LOW_IMAGE_RESOLUTION':'warning', 'FONT_NOT_EMBEDDED':'error',
                  'BLEED_BOX_TOO_SMALL':'warning', 'BLEEDBOX_MISSING':'warning',
                  'ICC_OUTPUT_INTENT_MISSING':'warning', 'SPOT_COLOR':'info',
                  'OVERPRINT_ENABLED':'info', 'NOMINAL_TAC_HIGH':'warning', 'GRAPHICS_TRANSPARENCY':'info',
                  'TRANSPARENCY_GROUP':'info', 'IMAGE_MASK':'info'}
LIMITS = {'bleed_mm':(0,100), 'image_ppi':(1,10000), 'mono_ppi':(1,10000)}


def get_profile(name, overrides=None):
    if name not in DEFAULTS:
        raise ValueError('unknown preflight profile')
    if overrides is not None and not isinstance(overrides, dict):
        raise ValueError('profile settings must be an object')
    profile = deepcopy(DEFAULTS[name]); profile['levels'] = dict(DEFAULT_LEVELS)
    overrides = overrides or {}
    if set(overrides) - (set(LIMITS) | {'rgb_level', 'levels', 'tac_limit'}):
        raise ValueError('unknown profile setting')
    for key, (low, high) in LIMITS.items():
        if key in overrides:
            value = overrides[key]
            if isinstance(value, bool) or not isinstance(value, (int,float)) or not low <= value <= high or not isfinite(value):
                raise ValueError(f'invalid {key}')
            profile[key] = value
    profile['tac_limit']=None
    if 'tac_limit' in overrides:
        value=overrides['tac_limit']
        if value is not None and (isinstance(value,bool) or not isinstance(value,(int,float)) or not 0<=value<=400 or not isfinite(value)):
            raise ValueError('invalid tac_limit')
        profile['tac_limit']=value
    if 'rgb_level' in overrides:
        if overrides['rgb_level'] not in LEVELS:
            raise ValueError('invalid rgb_level')
        profile['rgb_level'] = overrides['rgb_level']
    levels = overrides.get('levels', {})
    if not isinstance(levels, dict) or set(levels) - set(DEFAULT_LEVELS) or any(v not in LEVELS for v in levels.values()):
        raise ValueError('invalid rule severity')
    profile['levels'].update(levels)
    return profile
