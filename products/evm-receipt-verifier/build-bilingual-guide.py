"""Build the bilingual, read-only EVM receipt guide. Requires reportlab."""
from pathlib import Path
from xml.sax.saxutils import escape
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, PageBreak
from reportlab.lib.enums import TA_LEFT

root = Path(__file__).resolve().parent
out = root / "ajolopeso-evm-receipt-guide-es-en.pdf"
doc = SimpleDocTemplate(str(out), pagesize=(612,792), leftMargin=48, rightMargin=48,
                        topMargin=72, bottomMargin=54, title="Ajolopeso EVM receipt guide",
                        author="José Roberto de la Vega Arvizu", invariant=1)
styles = {
 "title": ParagraphStyle("title",fontName="Helvetica-Bold",fontSize=25,leading=30,textColor=colors.HexColor("#103b39"),spaceAfter=14),
 "head": ParagraphStyle("head",fontName="Helvetica-Bold",fontSize=14,leading=18,textColor=colors.HexColor("#166458"),spaceBefore=13,spaceAfter=5),
 "body": ParagraphStyle("body",fontName="Helvetica",fontSize=11.5,leading=16,textColor=colors.HexColor("#233b38"),spaceAfter=7),
 "code": ParagraphStyle("code",fontName="Courier",fontSize=9,leading=13,backColor=colors.HexColor("#e5f1e8"),borderPadding=8,spaceBefore=7,spaceAfter=11)
}
story=[]
def add(kind, text):
 story.append(Paragraph(escape(text),styles[kind]))
def code(lines):
 story.append(Paragraph("<br/>".join(escape(x) for x in lines),styles["code"]))
def footer(c, d):
 c.setFillColor(colors.HexColor("#103b39")); c.rect(0,776,612,16,fill=1,stroke=0)
 c.setFont("Helvetica-Bold",11); c.drawString(48,745,"AJOLOPESO  /  EVM")
 c.setFont("Helvetica",9); c.drawString(48,28,"José Roberto de la Vega Arvizu"); c.drawRightString(564,28,str(d.page))
sections=[
 {"title":"Guía de revisión de recibos", "intro":"Complemento práctico en español. El verificador consulta un nodo EVM y entrega una coincidencia técnica. No firma ni transmite operaciones.",
 "heads":["1. Preparar","2. Consultar","3. Interpretar","4. Registrar y proteger"],
 "body":["Instala Node.js 18 o posterior. Descarga verify-evm-payment.mjs y verify-evm-payment.test.mjs del repositorio público de Ajolopeso y guárdalos juntos. Ejecuta las pruebas locales y consulta la ayuda.",
 "Sustituye cada marcador por los datos del pedido. Escribe el comando en una sola línea. El ejemplo es una plantilla y requiere un recibo real o de prueba de la red indicada.",
 "El código 0 indica verified, 2 indica pending o rejected y 1 indica un error de entrada o del nodo. Revisa también el resultado JSON. Para ERC-20 añade --asset token --token DIRECCION_CONTRATO --decimals DECIMALES y verifica el contrato y sus decimales por separado.",
 "Guarda referencia, red, hash, destinatario, activo, importe y resultado. Comprueba manualmente que el hash no esté asignado a otro pedido. El nodo recibe datos de consulta. El resultado no acredita identidad, valor fiduciario ni autenticidad del token. Contrasta con otro nodo cuando corresponda." ]},
 {"title":"Receipt review guide", "intro":"Practical English companion. The verifier queries an EVM node and reports a technical match. It never signs or broadcasts transactions.",
 "heads":["1. Prepare","2. Query","3. Interpret","4. Record and protect"],
 "body":["Install Node.js 18 or later. Download verify-evm-payment.mjs and verify-evm-payment.test.mjs from the public Ajolopeso repository and keep them together. Run the local tests and view the help.",
 "Replace each placeholder with the order details. Enter the command on one line. This template needs a real or test receipt from the specified network.",
 "Exit code 0 means verified, 2 means pending or rejected, and 1 means an input or RPC error. Inspect the JSON result too. For ERC-20 add --asset token --token CONTRACT_ADDRESS --decimals DECIMALS and independently confirm the contract and decimals.",
 "Record the order reference, network, hash, recipient, asset, amount and result. Check manually that the hash is not assigned to another order. The node receives query data. The result does not establish identity, fiat value or token authenticity. Cross-check another node when appropriate."]}
]
for i,s in enumerate(sections):
 if i: story.append(PageBreak())
 add("title",s["title"]); add("body",s["intro"])
 for n,(h,b) in enumerate(zip(s["heads"],s["body"])):
  add("head",h); add("body",b)
  if n==0: code(["node --test verify-evm-payment.test.mjs","node verify-evm-payment.mjs --help"])
  if n==1: code(["node verify-evm-payment.mjs --rpc HTTPS_RPC --tx TX_HASH",
                 "--chain-id CHAIN_ID --recipient RECIPIENT --amount AMOUNT",
                 "--confirmations CONFIRMATIONS"])
 add("body","Repositorio / Repository")
 story.append(Paragraph('<link href="https://github.com/Rocket-Harbor-420/Ajolopeso/tree/10799cfa4b9690d823d71156364e03f423b4aac3/products/evm-receipt-verifier" color="#166458">Ajolopeso · EVM receipt verifier</link>',styles["body"]))
doc.build(story,onFirstPage=footer,onLaterPages=footer)
print(out.name)