"""Optional Chromium end-to-end check: python browser_test.py (requires playwright)."""
import os
import shutil
import tempfile
import threading
from pathlib import Path
from pypdf import PdfWriter
from pypdf.generic import RectangleObject, NameObject, DecodedStreamObject
from playwright.sync_api import sync_playwright, expect
from geometry import mm_to_pt
from service import make_server


def main():
    with tempfile.TemporaryDirectory() as root, make_server(0) as server:
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            path = Path(root) / 'sample.pdf'
            writer = PdfWriter()
            for angle in (0, 90):
                # Non-zero media origin and asymmetric borders test actual overlay positions.
                def pts(values): return [float(mm_to_pt(x)) for x in values]
                page = writer.add_blank_page(612, 864)
                page[NameObject('/MediaBox')] = RectangleObject(pts((10,20,226,323)))
                page[NameObject('/TrimBox')] = RectangleObject(pts((12,24,222,321)))
                page[NameObject('/BleedBox')] = RectangleObject(pts((10,20,226,323)))
                # Paint an asymmetric colored rectangle at trim coordinates.
                x,y,w,h=pts((12,24,210,297))
                content=DecodedStreamObject();content.set_data(f'0.88 0.94 0.90 rg {x} {y} {w} {h} re f 0.15 0.28 0.45 rg {x+35} {y+35} 90 40 re f'.encode())
                page[NameObject('/Contents')]=writer._add_object(content)
                page.rotate(angle)
            writer.write(path)
            with sync_playwright() as pw:
                executable = os.environ.get('CHROMIUM_PATH') or (pw.chromium.executable_path if Path(pw.chromium.executable_path).is_file() else shutil.which('chromium'))
                browser = pw.chromium.launch(executable_path=executable, args=['--no-sandbox'])
                tab = browser.new_page(viewport={'width':1360,'height':900})
                errors=[];tab.on('pageerror', lambda error: errors.append(str(error)))
                tab.goto(f'http://127.0.0.1:{server.server_port}')
                tab.locator('#file').set_input_files(path)
                expect(tab.locator('#paper')).to_be_visible(timeout=20000)
                expect(tab.locator('#pageText')).to_have_text('1 / 2')
                expect(tab.locator('[data-box=TrimBox]')).to_be_visible()
                tab.locator('#profileDetails summary').click()
                tab.locator('#imageLimit').fill('280')
                tab.locator('#saveProfile').click()
                expect(tab.locator('#settingsStatus')).to_contain_text('gespeichert')
                tab.locator('#profile').select_option('digital')
                tab.locator('#profile').select_option('offset')
                expect(tab.locator('#imageLimit')).to_have_value('280')
                tab.locator('#resetProfile').click()
                expect(tab.locator('#imageLimit')).to_have_value('300')
                tab.locator('#profileDetails summary').click()
                expect(tab.locator('#objects .object-row').first).to_be_visible()
                tab.locator('#preset').select_option('210,297')
                tab.locator('#check').click()
                expect(tab.get_by_text('Innerhalb der Formattoleranz')).to_be_visible(timeout=20000)
                expect(tab.locator('#paper')).to_be_visible(timeout=20000)
                tab.locator('#next').click()
                expect(tab.locator('#pageText')).to_have_text('2 / 2')
                expect(tab.locator('#paper')).to_be_visible(timeout=20000)
                expect(tab.get_by_text('Außerhalb der Formattoleranz', exact=True)).to_be_visible()
                # Rotation 90: bottom margin becomes left, left margin becomes top.
                bounds=tab.locator('[data-box=TrimBox]').evaluate('(n)=>({left:parseFloat(n.style.left),top:parseFloat(n.style.top)})')
                assert abs(bounds['left']-4/303*100)<0.001, bounds
                assert abs(bounds['top']-2/216*100)<0.001, bounds
                tab.locator('#preset').select_option('297,210')
                tab.locator('#check').click()
                expect(tab.get_by_text('Innerhalb der Formattoleranz')).to_be_visible(timeout=20000)
                expect(tab.locator('#paper')).to_be_visible(timeout=20000)
                tab.get_by_role('checkbox', name='TrimBox anzeigen').uncheck()
                expect(tab.locator('[data-box=TrimBox]')).to_have_count(0)
                tab.get_by_role('checkbox', name='TrimBox anzeigen').check()
                expect(tab.locator('[data-box=TrimBox]')).to_be_visible()
                tab.locator('#zoom').select_option('150')
                assert tab.locator('#paper').evaluate('(n)=>parseFloat(n.style.width)')>1600
                tab.locator('#zoom').select_option('fit')
                tab.locator('#editOperation').select_option('rotate')
                tab.locator('#prepareEdit').click()
                expect(tab.locator('#approvalLabel')).to_be_visible(timeout=20000)
                expect(tab.locator('#applyEdit')).to_be_disabled()
                tab.locator('#approveEdit').check()
                with tab.expect_download(timeout=90000) as downloaded:
                    tab.locator('#applyEdit').click()
                assert downloaded.value.suggested_filename.endswith('-korrigiert.zip')
                tab.locator('#imposeDetails summary').click()
                tab.locator('#imposeBleed').fill('1')
                tab.locator('#imposePlan').click()
                expect(tab.locator('#imposeLayout')).to_be_visible(timeout=20000)
                expect(tab.locator('#imposeSummary')).to_contain_text('Nutzen')
                expect(tab.locator('#imposeApply')).to_be_disabled()
                tab.locator('#imposePreview').click()
                expect(tab.locator('#imposePreviewImage')).to_be_visible(timeout=20000)
                tab.locator('#imposeApprove').check()
                with tab.expect_download(timeout=90000) as downloaded:
                    tab.locator('#imposeApply').click()
                assert downloaded.value.suggested_filename.endswith('-druckbogen.zip')
                tab.locator('#imposeDuplex').select_option('separate')
                tab.locator('#imposeBackPage').fill('1')
                # Source page 2 is rotated: use identical displayed dimensions
                # only after switching to a matching fixture; here fail closed.
                tab.locator('#imposePlan').click()
                expect(tab.locator('#imposeStatus')).to_contain_text('sizes must match',timeout=20000)
                expect(tab.locator('#imposeApply')).to_be_disabled()
                tab.locator('#imposeMethod').select_option('cut_stack')
                tab.locator('#imposeDuplex').select_option('single')
                tab.locator('#imposeStart').fill('1')
                tab.locator('#imposeEnd').fill('1')
                tab.locator('#imposePlan').click()
                expect(tab.locator('#imposeSummary')).to_contain_text('1 Datensätze',timeout=20000)
                tab.locator('#imposePreview').click()
                expect(tab.locator('#imposePreviewImage')).to_be_visible(timeout=20000)
                tab.locator('#imposeApprove').check()
                with tab.expect_download(timeout=90000) as downloaded:
                    tab.locator('#imposeApply').click()
                assert downloaded.value.suggested_filename.endswith('-cut-stack.zip')
                tab.locator('#imposeMethod').select_option('gang')
                tab.locator('#imposePlan').click()
                expect(tab.locator('#imposeSummary')).to_contain_text('200 Exemplare',timeout=20000)
                expect(tab.locator('#imposeLayout')).to_be_visible()
                tab.locator('#imposePreview').click()
                expect(tab.locator('#imposePreviewImage')).to_be_visible(timeout=20000)
                tab.locator('#imposeApprove').check()
                with tab.expect_download(timeout=90000) as downloaded:
                    tab.locator('#imposeApply').click()
                assert downloaded.value.suggested_filename.endswith('-sammelformen.zip')
                booklet_path=Path(root)/'booklet.pdf';bw=PdfWriter()
                for i in range(4):
                    p=bw.add_blank_page(80,60);p[NameObject('/TrimBox')]=RectangleObject((0,0,80,60));c=DecodedStreamObject();c.set_data(b'0 0 1 rg 0 0 80 60 re f');p[NameObject('/Contents')]=bw._add_object(c)
                bw.write(booklet_path)
                tab.locator('#file').set_input_files(booklet_path)
                expect(tab.locator('#pageText')).to_have_text('1 / 4',timeout=20000)
                tab.locator('#imposeMethod').select_option('booklet')
                tab.locator('#imposeBleed').fill('0')
                tab.locator('#imposeMode').select_option('grid')
                tab.locator('#imposeCols').fill('1');tab.locator('#imposeRows').fill('1')
                tab.locator('#imposeRotation').select_option('0')
                tab.locator('#imposePlan').click()
                expect(tab.locator('#imposeSummary')).to_contain_text('4 Seiten',timeout=20000)
                tab.locator('#imposePreview').click()
                expect(tab.locator('#imposePreviewImage')).to_be_visible(timeout=20000)
                tab.locator('#imposeApprove').check()
                with tab.expect_download(timeout=90000) as downloaded:
                    tab.locator('#imposeApply').click()
                assert downloaded.value.suggested_filename.endswith('-broschuere.zip')
                tab.locator('#imposeMethod').select_option('fold_signature')
                tab.locator('#foldPreset').select_option('4_parallel')
                tab.locator('#imposePlan').click()
                expect(tab.locator('#imposeSummary')).to_contain_text('1 Falzbogen à 4 Seiten',timeout=20000)
                tab.locator('#imposeSide').select_option('2')
                tab.locator('#imposePreview').click()
                expect(tab.locator('#imposePreviewImage')).to_be_visible(timeout=20000)
                tab.locator('#imposeApprove').check()
                with tab.expect_download(timeout=90000) as downloaded:
                    tab.locator('#imposeApply').click()
                assert downloaded.value.suggested_filename.endswith('-falzmodell.zip')
                tab.locator('#imposeMethod').select_option('binding')
                tab.locator('#bindType').select_option('sewn')
                tab.locator('#bindSection').select_option('4')
                tab.locator('#imposePlan').click()
                expect(tab.locator('#imposeSummary')).to_contain_text('1 Lagen (4)',timeout=20000)
                tab.locator('#imposePreview').click()
                expect(tab.locator('#imposePreviewImage')).to_be_visible(timeout=20000)
                tab.locator('#imposeApprove').check()
                with tab.expect_download(timeout=90000) as downloaded:
                    tab.locator('#imposeApply').click()
                assert downloaded.value.suggested_filename.endswith('-buchbindung.zip')
                tab.locator('#imposeMethod').select_option('manual')
                tab.locator('#imposeDuplex').select_option('separate')
                expect(tab.locator('#manualThumbs button')).to_have_count(4,timeout=20000)
                expect(tab.locator('#manualThumbNote')).to_contain_text('Seite auf den Bogen',timeout=20000)
                tab.locator('#manualThumbs button').first.click()
                tab.locator('#manualCanvas').click()
                expect(tab.locator('#manualPage')).to_have_value('1')
                tab.locator('#manualOverlay').check()
                tab.locator('#manualAlpha').fill('65')
                expect(tab.locator('#manualAlphaLabel')).to_have_text('65 %')
                tab.locator('#manualBack').fill('2')
                tab.locator('#manualBack').press('Tab')
                tab.locator('#manualX').fill('15')
                tab.locator('#manualX').press('Tab')
                tab.locator('#manualRot').select_option('180')
                tab.locator('#imposePlan').click()
                expect(tab.locator('#imposeSummary')).to_contain_text('1 individuelle Nutzen',timeout=20000)
                tab.locator('#imposePreview').click()
                expect(tab.locator('#imposePreviewImage')).to_be_visible(timeout=20000)
                tab.locator('#imposeApprove').check()
                with tab.expect_download(timeout=90000) as downloaded:
                    tab.locator('#imposeApply').click()
                assert downloaded.value.suggested_filename.endswith('-individuell.zip')
                with tab.expect_download(timeout=90000) as tpl:
                    tab.locator('#manualSave').click()
                assert tpl.value.suggested_filename.endswith('.json')
                tab.locator('#machineFields summary').click()
                tab.locator('#machineSelect').select_option('e0')
                tab.locator('#machineApply').click()
                expect(tab.locator('#imposeW')).to_have_value('450')
                tab.locator('#imposeB').fill('13')
                tab.locator('#machineName').fill('Testmaschine')
                tab.locator('#machineSave').click()
                expect(tab.locator('#machineActive')).to_contain_text('Testmaschine')
                tab.locator('#imposeB').fill('9')
                tab.locator('#machineApply').click()
                expect(tab.locator('#imposeB')).to_have_value('13')
                with tab.expect_download(timeout=20000) as machine_download:
                    tab.locator('#machineExport').click()
                assert machine_download.value.suggested_filename=='PrintPilot-Maschinenprofile.json'
                if os.environ.get('VIEWER_SCREENSHOT'): tab.screenshot(path=os.environ['VIEWER_SCREENSHOT'])
                assert not errors, errors
                browser.close()
            print('Browser E2E: passed')
        finally:
            server.shutdown();worker.join()


if __name__ == '__main__':
    main()
