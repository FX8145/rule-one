import re
import zipfile
from datetime import date
from xml.sax.saxutils import escape, quoteattr

TEXT, HEAD, DATE, NUM, MONEY, R, WRAP, T_TEXT, T_NUM, T_MONEY = range(10)

HEAD_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PKG = "http://schemas.openxmlformats.org/package/2006"
BAD = re.compile("[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]")


def col(i):
    name = ""
    i += 1
    while i:
        i, r = divmod(i - 1, 26)
        name = chr(65 + r) + name
    return name


def cell(ref, value, style):
    if value is None or value == "":
        return f'<c r="{ref}" s="{style}"/>'
    if isinstance(value, date):
        return f'<c r="{ref}" s="{style}"><v>{(value - date(1899, 12, 30)).days}</v></c>'
    if isinstance(value, str):
        return (f'<c r="{ref}" s="{style}" t="inlineStr"><is><t xml:space="preserve">'
                f"{escape(BAD.sub('', value))}</t></is></c>")
    return f'<c r="{ref}" s="{style}"><v>{value}</v></c>'


def styles(sign):
    money = quoteattr(f'"{sign}"#,##0.00;-"{sign}"#,##0.00')
    xfs = [(0, 0, 0, ""), (0, 1, 2, ""), (164, 0, 0, ""), (0, 0, 0, ""), (165, 0, 0, ""), (2, 0, 0, ""),
           (0, 0, 0, '<alignment vertical="top" wrapText="1"/>'), (0, 1, 0, ""), (0, 1, 0, ""), (165, 1, 0, "")]
    body = "".join(f'<xf numFmtId="{n}" fontId="{f}" fillId="{fill}" borderId="0" xfId="0" applyNumberFormat="1" '
                   f'applyFont="1" applyFill="1" applyAlignment="1">{a or "<alignment vertical=" + chr(34) + "top" + chr(34) + "/>"}</xf>'
                   for n, f, fill, a in xfs)
    return (f'{HEAD_XML}<styleSheet xmlns="{MAIN}"><numFmts count="2"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/>'
            f'<numFmt numFmtId="165" formatCode={money}/></numFmts>'
            '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
            '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
            '<fill><patternFill patternType="solid"><fgColor rgb="FFDCEBE5"/></patternFill></fill></fills>'
            '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>'
            f'<cellXfs count="{len(xfs)}">{body}</cellXfs></styleSheet>')


def write(path, sheet, columns, rows, total, sign):
    out = [f'{HEAD_XML}<worksheet xmlns="{MAIN}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" '
           'activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>']
    out += [f'<col min="{i + 1}" max="{i + 1}" width="{w}" customWidth="1"/>' for i, (_, w, _) in enumerate(columns)]
    out.append('</cols><sheetData><row r="1">')
    out += [cell(f"{col(i)}1", title, HEAD) for i, (title, _, _) in enumerate(columns)]
    out.append("</row>")
    for n, row in enumerate(rows, 2):
        out.append(f'<row r="{n}">' + "".join(cell(f"{col(i)}{n}", v, columns[i][2]) for i, v in enumerate(row)) + "</row>")
    n = len(rows) + 2
    out.append(f'<row r="{n}">')
    for i, (value, formula) in enumerate(total):
        style = T_TEXT if isinstance(value, str) else T_MONEY if columns[i][2] == MONEY else T_NUM
        if formula:
            c = col(i)
            out.append(f'<c r="{c}{n}" s="{style}"><f>SUM({c}2:{c}{n - 1})</f><v>{value}</v></c>')
        else:
            out.append(cell(f"{col(i)}{n}", value, style))
    out.append(f'</row></sheetData><autoFilter ref="A1:{col(len(columns) - 1)}{n - 1}"/></worksheet>')

    with zipfile.ZipFile(path, "x", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", f'{HEAD_XML}<Types xmlns="{PKG}/content-types">'
                   '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                   '<Default Extension="xml" ContentType="application/xml"/>'
                   + "".join(f'<Override PartName="/xl/{p}.xml" ContentType="application/vnd.openxmlformats-officedocument.'
                             f'spreadsheetml.{t}+xml"/>' for p, t in (("workbook", "sheet.main"),
                                                                     ("worksheets/sheet1", "worksheet"), ("styles", "styles")))
                   + "</Types>")
        z.writestr("_rels/.rels", f'{HEAD_XML}<Relationships xmlns="{PKG}/relationships"><Relationship Id="rId1" '
                   f'Type="{REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>')
        z.writestr("xl/workbook.xml", f'{HEAD_XML}<workbook xmlns="{MAIN}" xmlns:r="{REL}"><sheets>'
                   f'<sheet name={quoteattr(sheet)} sheetId="1" r:id="rId1"/></sheets></workbook>')
        z.writestr("xl/_rels/workbook.xml.rels", f'{HEAD_XML}<Relationships xmlns="{PKG}/relationships">'
                   f'<Relationship Id="rId1" Type="{REL}/worksheet" Target="worksheets/sheet1.xml"/>'
                   f'<Relationship Id="rId2" Type="{REL}/styles" Target="styles.xml"/></Relationships>')
        z.writestr("xl/styles.xml", styles(sign))
        z.writestr("xl/worksheets/sheet1.xml", "".join(out))
