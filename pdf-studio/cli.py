"""Local read-only CLI for the geometry engine."""
import argparse
import json
import sys
from inspection import inspect_pdf
from pypdf.errors import PdfReadError


def main():
    parser = argparse.ArgumentParser(description="PrintPilot PDF Studio — geometry inspection")
    parser.add_argument("pdf")
    parser.add_argument("--target-mm", nargs=2, metavar=("WIDTH", "HEIGHT"))
    parser.add_argument("--tolerance-mm", default="0.25")
    parser.add_argument("--profile", choices=("offset", "digital"))
    parser.add_argument("--profile-settings", help="JSON object with profile overrides")
    args = parser.parse_args()
    try:
        overrides = json.loads(args.profile_settings) if args.profile_settings is not None else None
        if args.profile_settings is not None and not isinstance(overrides, dict):
            raise ValueError("profile settings must be an object")
        report = inspect_pdf(args.pdf, args.target_mm, args.tolerance_mm, args.profile, overrides)
    except (OSError, ValueError, PdfReadError, TypeError, ArithmeticError) as error:
        print(f"PDF inspection failed: {error}", file=sys.stderr)
        return 2
    print(json.dumps(report, indent=2))
    return 1 if (any(page["issues"] for page in report["pages"]) or any(f["severity"] in ("warning", "error") for f in report.get("preflight", {}).get("findings", []))) else 0


if __name__ == "__main__":
    raise SystemExit(main())
