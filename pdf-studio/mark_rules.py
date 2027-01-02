"""Physical stroke widths and process white shared by preflight and editing."""
from math import hypot, isclose

MIN_STROKE_PT = 0.25


def stroke_scale(matrix, unit):
    a, b, c, d = matrix[:4]
    length = hypot(a, b)
    if length and isclose(length, hypot(c, d)) and abs(a*c+b*d) < 1e-8 * length**2:
        return length * float(unit)
    return None


def white_overprint(kind, values, enabled):
    expected = {'gray':(1,), 'rgb':(1,1,1), 'cmyk':(0,0,0,0)}.get(kind)
    return bool(enabled and expected and values is not None and tuple(values) == expected)
