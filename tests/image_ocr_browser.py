"""Actual WASM OCR via local HTTP server. No external OCR/API, synthetic canvas only."""
import unittest,os
from playwright.sync_api import sync_playwright
class OCR(unittest.TestCase):
    def test_actual_bilingual_recognition(self):
        with sync_playwright() as p:
            b=getattr(p,os.environ.get('OCR_BROWSER','chromium')).launch()
            ctx=b.new_context(service_workers='block')
            blocked=[]
            def guard(r):
                if r.request.url.startswith(('http://127.0.0.1:4173/','blob:','data:')):r.continue_()
                else:blocked.append(r.request.url.split('?')[0]);r.abort()
            ctx.route('**/*',guard)
            page=ctx.new_page()
            page.goto('http://127.0.0.1:4173/customer-service-v1/ocr-test-fixture.html')
            result=page.evaluate("""async()=>{const {recognizeImage,analyzeOcr}=await import('./image-ocr.mjs');
              const c=document.createElement('canvas');c.width=1500;c.height=420;const x=c.getContext('2d');
              x.fillStyle='white';x.fillRect(0,0,c.width,c.height);x.fillStyle='black';x.font='bold 60px sans-serif';
              x.fillText('THANH TOÁN QR',50,100);x.fillText('Dịch vụ ngân hàng',50,200);x.fillText('PAYMENT SERVICE',50,300);
              const blob=await new Promise(r=>c.toBlob(r,'image/png'));const file=new File([blob],'qa.png',{type:'image/png'});
              const d=await recognizeImage(file,{layout:'block'});return {text:d.text,analysis:analyzeOcr(d)};}""")
            self.assertIn('THANH TOÁN QR',result['text'].upper())
            self.assertIn('PAYMENT SERVICE',result['text'].upper())
            self.assertIn('NGÂN HÀNG',result['text'].upper())
            self.assertGreaterEqual(result['analysis']['confidence'],70)
            self.assertFalse(blocked,blocked)
            ctx.close();b.close()
if __name__=='__main__':unittest.main()
