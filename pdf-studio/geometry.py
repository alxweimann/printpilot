"""Pure geometry foundation; no PDF mutation or implicit scaling."""
from decimal import Decimal, localcontext

D = Decimal
FORMATS = {"A3": (297,420), "A4": (210,297), "A5": (148,210), "A6": (105,148), "DL": (99,210), "CARD": (55,85)}

def mm_to_pt(value):
    with localcontext() as ctx:
        ctx.prec = 40
        return D(str(value)) * 72 / D("25.4")

def pt_to_mm(value):
    with localcontext() as ctx:
        ctx.prec = 40
        return D(str(value)) * D("25.4") / 72

def plan_trim(box, target_mm, tolerance_mm="0.25", user_unit=1):
    """Plan a centered box-only correction in unrotated PDF coordinates.
    Caller must resolve inherited boxes and rotation, validate content/bleed,
    and obtain approval before applying. No automatic format guessing.
    """
    with localcontext() as ctx:
        ctx.prec = 40
        x0,y0,x1,y1 = map(lambda x:D(str(x)),box)
        w,h = map(lambda x:D(str(x)),target_mm)
        unit,tol = D(str(user_unit)),D(str(tolerance_mm))
        if not all(v.is_finite() for v in (x0,y0,x1,y1,w,h,unit,tol)):
            raise ValueError("Non-finite geometry")
        if min(x1-x0,y1-y0,w,h,unit)<=0 or tol<0:
            raise ValueError("Invalid geometry")
        actual = (pt_to_mm((x1-x0)*unit),pt_to_mm((y1-y0)*unit))
        delta = (w-actual[0],h-actual[1])
        tw,th = mm_to_pt(w)/unit,mm_to_pt(h)/unit
        cx,cy = (x0+x1)/2,(y0+y1)/2
        return {"actual_mm":actual,"target_mm":(w,h),"delta_mm":delta,
                "within_tolerance":all(abs(v)<=tol for v in delta),
                "proposed_box":(cx-tw/2,cy-th/2,cx+tw/2,cy+th/2),
                "requires_validation":True}
