"""Read-only correction proposals tied to the exact input revision."""
from decimal import Decimal as D


def make_plan(pages, sha256):
    actions = []
    for page in pages:
        proposal = page.get('trim_plan')
        if not proposal or not proposal.get('geometry_candidate'):
            continue
        # No plan for differences below numeric noise. Only exact box coordinates;
        # artwork/bleed coverage and content safety must be validated before applying.
        if max(abs(D(v)) for v in proposal['delta_display_mm']) < D('0.000001'):
            continue
        actions.append({'id': f'page-{page["page"]}-trimbox', 'operation':'set_trim_box',
                        'page':page['page'], 'expected_box_pdf':page['boxes']['TrimBox']['coordinates_pdf'],
                        'proposed_box_pdf':proposal['proposed_box_pdf'],
                        'target_mm':proposal['target_display_mm'], 'delta_mm':proposal['delta_display_mm'],
                        'content_scaled':False, 'requires_validation':True, 'requires_explicit_approval':True})
    return {'version':1, 'source_sha256':sha256, 'state':'proposal_only', 'actions':actions, 'applied':False}
