from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.utils import simpleSplit
from pathlib import Path

root = Path(__file__).resolve().parent
for name, file in [('Body','arial.ttf'),('Bold','arialbd.ttf')]:
    pdfmetrics.registerFont(TTFont(name, 'C:/Windows/Fonts/' + file))
c = canvas.Canvas(str(root/'Ajolopeso-investor-brief-es-en-20261220.pdf'), pagesize=(960,540))
c.setTitle('Ajolopeso | Investor brief / Resumen de inversión')
navy, ink, muted, accent, paper = '#102837','#163344','#476273','#087F80','#F1F7F5'
def rect(x,y,w,h,color):
    c.setFillColor(HexColor(color)); c.rect(x,y,w,h,fill=1,stroke=0)
def label(x,y,s,size=12,font='Body',color=ink):
    c.setFillColor(HexColor(color)); c.setFont(font,size); c.drawString(x,y,s)
def para(x,y,s,width=390,size=16,color=ink):
    for line in simpleSplit(s,'Body',size,width):
        label(x,y,line,size,'Body',color); y -= size*1.35
    return y
def page(n, title, subtitle, es, en):
    rect(0,0,960,540,paper); rect(0,451,960,89,navy); rect(0,0,960,5,accent)
    label(38,507,'AJOLOPESO  /  INVESTOR BRIEF',11,'Bold','#92E2D3')
    label(38,469,title,29,'Bold','#FFFFFF')
    label(38,425,subtitle,13,'Body',muted)
    rect(38,49,430,353,'#FFFFFF'); rect(492,49,430,353,'#FFFFFF')
    for x,lang,items in [(56,'ESPAÑOL',es),(510,'ENGLISH',en)]:
        label(x,375,lang,11,'Bold',accent); y=344
        for heading,body in items:
            label(x,y,heading,16,'Bold',ink); y=para(x,y-24,body,390,14)-20
        if y < 36: raise ValueError(f'Page {n} overflow: {y}')
    label(38,22,'José Roberto de la Vega Arvizu  |  San José Iturbide, Guanajuato, México',10,'Body',muted)
    label(865,22,f'20 DEC 2026  /  {n}',9,'Bold',muted); c.showPage()
page(1,'Cada pedido, con un comprobante claro','Payment reconciliation  /  Merchant tools',[
('El problema','Los comercios necesitan vincular cada pedido con una transferencia y distinguir un envío pendiente de un pago confirmado.'),
('La propuesta','Solicitudes de pago y verificación de red, activo, importe, destinatario y recibo para equipos que integran pagos EVM.'),
('Cliente inicial','Comercios digitales y equipos de desarrollo que evalúan conciliación de pagos en stablecoins.')],[
('The problem','Merchants need to link each order to a transfer and distinguish a pending submission from a confirmed payment.'),
('The proposal','Payment requests and checks of network, asset, amount, recipient and receipt for teams integrating EVM payments.'),
('Initial customer','Digital merchants and engineering teams evaluating stablecoin payment reconciliation.')])
page(2,'Producto y evidencia','Product status  /  20 December 2026',[
('Disponible para evaluación','SDK, herramientas de verificación, documentación y API de piloto en Base. La recepción general está pausada.'),
('Estado de red','Base USDC dispone de un servicio candidato. La operación comercial requiere un pago real conciliado y recuperación independiente.'),
('Límites','AJOP y AXO son líneas experimentales. No se acredita emisión comercial, reserva financiada ni redención activa.')],[
('Available for evaluation','SDK, verification tools, documentation and a Base pilot API. General intake is paused.'),
('Network status','Base USDC has a candidate service. Commercial operation requires a reconciled real payment and independent recovery.'),
('Limits','AJOP and AXO are experimental lines. Commercial issuance, funded reserves and active redemption are not established.')])
page(3,'Modelo comercial y hoja de ruta','Business model  /  Milestones',[
('Ingresos propuestos','Pilotos de integración y conciliación, desarrollo a medida y soporte. Precios sujetos al alcance acordado con cada cliente.'),
('Siguiente hito','Conseguir un comercio piloto externo, completar una operación real autorizada, medir conciliación y documentar recuperación.'),
('Después','Convertir pilotos en integraciones repetibles. Evaluar funcionalidades de tokens por separado, sujetas a revisión y financiación.')],[
('Proposed revenue','Integration and reconciliation pilots, custom development and support. Pricing depends on the agreed customer scope.'),
('Next milestone','Secure an external merchant pilot, complete an authorized real transaction, measure reconciliation and document recovery.'),
('Then','Turn pilots into repeatable integrations. Evaluate token features separately, subject to review and funding.')])
page(4,'Conversación de inversión','Funding discussion  /  Contact',[
('Uso de fondos','Prioridad propuesta para infraestructura operativa, integración comercial, seguridad y soporte. Presupuesto final por hitos a acordar.'),
('Condiciones','Buscamos conversar sobre etapa temprana. Valuación, instrumento, participación y exclusividad quedan sujetos a negociación expresa.'),
('Contacto','José Roberto de la Vega Arvizu · ajolopeso-proyecto.sunsetgull22.chatgpt.site/inversionistas.html')],[
('Use of funds','Proposed priorities are operating infrastructure, commercial integration, security and support. Milestone budget to be agreed.'),
('Terms','We welcome an early-stage discussion. Valuation, instrument, ownership and exclusivity require explicit negotiation.'),
('Contact','José Roberto de la Vega Arvizu · ajolopeso-proyecto.sunsetgull22.chatgpt.site/inversionistas.html')])
c.save()
