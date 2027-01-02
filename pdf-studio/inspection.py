"""Read-only page geometry inspection. No PDF/X conformance claims or PDF edits."""
from decimal import Decimal as D
from pathlib import Path
from hashlib import sha256
from correction_plan import make_plan
from pypdf import PdfReader
from pypdf.errors import PdfReadError
from geometry import pt_to_mm, plan_trim

MAX_BYTES = 100 * 1024 * 1024
MAX_PAGES = 1000
BOXES = ("/MediaBox", "/CropBox", "/TrimBox", "/BleedBox", "/ArtBox")


def decimal(value):
    result = D(str(value))
    if not result.is_finite():
        raise ValueError("Non-finite PDF coordinate")
    return result


def rectangle(value):
    if len(value) != 4:
        raise ValueError("Expected four PDF coordinates")
    rect = tuple(decimal(v) for v in value)
    if rect[2] <= rect[0] or rect[3] <= rect[1]:
        raise ValueError("Invalid PDF rectangle")
    return rect


def contains(outer, inner):
    return (outer[0] <= inner[0] and outer[1] <= inner[1]
            and outer[2] >= inner[2] and outer[3] >= inner[3])


def dimensions(box, unit, rotation):
    dims = tuple(pt_to_mm(v * unit) for v in (box[2] - box[0], box[3] - box[1]))
    return dims[::-1] if rotation in (90, 270) else dims


def strings(values):
    return [str(v) for v in values]


def inspect_page(page, number, target_mm=None, tolerance_mm="0.25"):
    issues = []
    boxes = {}
    sources = {}
    # PdfReader resolves inheritable MediaBox, CropBox and Rotate while flattening
    # the page tree. Do not use page.trimbox properties: they create default keys.
    for key in BOXES:
        name = key[1:]
        value = page.get(key)
        if value is not None:
            boxes[name] = rectangle(value.get_object())
            sources[name] = "defined"
        elif key == "/MediaBox":
            raise ValueError("MediaBox missing")
        else:
            fallback = "MediaBox" if key == "/CropBox" else "CropBox"
            boxes[name] = boxes[fallback]
            sources[name] = "default:" + fallback

    unit = decimal(page.get("/UserUnit", 1))
    raw_rotation = decimal(page.get("/Rotate", 0))
    if unit <= 0 or unit > 75000:
        raise ValueError("Invalid UserUnit")
    if raw_rotation % 90:
        raise ValueError("Invalid page rotation")
    rotation = int(raw_rotation) % 360

    if sources["TrimBox"] != "defined":
        issues.append("TRIMBOX_MISSING")
    if sources["BleedBox"] != "defined":
        issues.append("BLEEDBOX_MISSING")
    for name in BOXES[1:]:
        name = name[1:]
        if not contains(boxes["MediaBox"], boxes[name]):
            issues.append(name.upper() + "_OUTSIDE_MEDIABOX")
    if not contains(boxes["CropBox"], boxes["TrimBox"]):
        issues.append("TRIMBOX_OUTSIDE_CROPBOX")
    if not contains(boxes["BleedBox"], boxes["TrimBox"]):
        issues.append("TRIMBOX_OUTSIDE_BLEEDBOX")

    trim, bleed = boxes["TrimBox"], boxes["BleedBox"]
    margins = (trim[0] - bleed[0], trim[1] - bleed[1],
               bleed[2] - trim[2], bleed[3] - trim[3])
    output = {
        "page": number, "rotation": rotation, "user_unit": str(unit),
        "boxes": {name: {"coordinates_pdf": strings(box), "source": sources[name],
                          "size_mm": strings(dimensions(box, unit, rotation))}
                  for name, box in boxes.items()},
        # Physical distances in unrotated PDF coordinates; no artwork coverage claim.
        "bleed_box_margins_mm_pdf_left_bottom_right_top":
            strings(pt_to_mm(v * unit) for v in margins),
        "issues": issues, "trim_plan": None,
    }
    if target_mm is not None:
        target = tuple(decimal(v) for v in target_mm)
        pdf_target = target[::-1] if rotation in (90, 270) else target
        plan = plan_trim(trim, pdf_target, tolerance_mm, unit)
        delta = plan["delta_mm"][::-1] if rotation in (90, 270) else plan["delta_mm"]
        # Never suggest an applicable correction if geometry is suspect or trim
        # is only a fallback. Content coverage still needs separate checks.
        candidate = plan["proposed_box"]
        output["trim_plan"] = {
            "target_display_mm": strings(target),
            "delta_display_mm": strings(delta),
            "within_tolerance": plan["within_tolerance"],
            "proposed_box_pdf": strings(candidate),
            "geometry_candidate": (not issues and plan["within_tolerance"]
                                   and contains(boxes["CropBox"], candidate)
                                   and contains(bleed, candidate)),
            "requires_validation": True,
        }
        if not plan["within_tolerance"]:
            issues.append("FORMAT_OUTSIDE_TOLERANCE")
    return output


def inspect_pdf(path, target_mm=None, tolerance_mm="0.25", profile=None, profile_settings=None):
    if profile is None and profile_settings is not None:
        raise ValueError("profile settings require a profile")
    path = Path(path)
    if not path.is_file() or path.stat().st_size > MAX_BYTES:
        raise ValueError("PDF missing or exceeds size limit")
    if target_mm is not None:
        target_mm = tuple(decimal(v) for v in target_mm)
        if len(target_mm) != 2 or min(target_mm) <= 0:
            raise ValueError("Target format must contain two positive dimensions")
    if decimal(tolerance_mm) < 0:
        raise ValueError("Tolerance must be non-negative")
    with path.open("rb") as stream:
        source_hash = sha256()
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            source_hash.update(chunk)
        stream.seek(0)
        reader = PdfReader(stream, strict=True)
        if reader.is_encrypted:
            raise ValueError("Encrypted PDFs are not supported")
        count = len(reader.pages)
        if not 1 <= count <= MAX_PAGES:
            raise ValueError("Unsupported page count")
        pages = []
        for number, page in enumerate(reader.pages, 1):
            try:
                pages.append(inspect_page(page, number, target_mm, tolerance_mm))
            except (ValueError, TypeError, ArithmeticError, PdfReadError) as exc:
                pages.append({"page": number, "issues": ["INVALID_PAGE_GEOMETRY"],
                              "detail": str(exc), "trim_plan": None})
        report = {"schema_version": 1, "pdf_version": reader.pdf_header,
                  "page_count": count, "pages": pages,
                  "scope": "geometry_only", "production_approved": False,
                  "source_sha256": source_hash.hexdigest(), "tolerance_mm": str(decimal(tolerance_mm)),
                  "correction_plan": make_plan(pages, source_hash.hexdigest())}
        if profile is not None:
            from preflight import run_preflight
            report["preflight"] = run_preflight(reader, pages, profile, profile_settings, source=path)
            report["scope"] = "partial_preflight"
        return report
