import React, { useState } from 'react';
import IconButton from './IconButton';
import { formatMoney } from '../../utils/money';

// Open a styled PDF in a new tab (print or download from there). The button builds a plain description of the report (title, key figures, tables) and the PDF is
// drawn in the browser (jsPDF, loaded only when you click): a header with the logo, key-figure boxes, compact striped
// tables with repeating headers, and a page footer. Colours follow the app's accent colour.
//
// spec: { title, subtitle, meta: ['Ledger: Family', ...], tiles: [{ label, lines: [{ label, value, strong }] }],
//         sections: [{ title, note, columns: [{ key, label, align, width }], rows: [{ ...key: text, _strong, _muted }], footer: { key: text } }] }
// Text only: format money with `money(minor, currency)` below.
export const money = (minor, cur) => `${formatMoney(minor)}${cur ? ` ${cur}` : ''}`;

const hexToRgb = c => {
  const m = /^#?([0-9a-f]{6})$/i.exec((c || '').trim());
  if (m) return [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16));
  const r = /rgba?\((\d+)[ ,]+(\d+)[ ,]+(\d+)/.exec(c || '');
  return r ? [Number(r[1]), Number(r[2]), Number(r[3])] : [47, 93, 80];
};
const accentRgb = () => {
  const v = getComputedStyle(document.documentElement).getPropertyValue('--accent');
  return hexToRgb(v);
};
const mix = (rgb, t) => rgb.map(x => Math.round(x + (255 - x) * t));

// The app logo (public/favicon.svg) as a PNG data URL, so it can be placed in the PDF. Null when it cannot load.
const loadLogo = () => new Promise(resolve => {
  const img = new Image();
  img.onload = () => {
    try {
      const c = document.createElement('canvas'); c.width = 256; c.height = 256;
      c.getContext('2d').drawImage(img, 0, 0, 256, 256);
      resolve(c.toDataURL('image/png'));
    } catch (e) { resolve(null); }
  };
  img.onerror = () => resolve(null);
  img.src = '/favicon.svg';
});

export async function buildPdf(spec) {
  const [{ jsPDF }, autoTableMod, logo] = await Promise.all([import('jspdf'), import('jspdf-autotable'), loadLogo()]);
  const autoTable = autoTableMod.default || autoTableMod.autoTable;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210; const M = 12; const CW = W - 2 * M;
  const A = accentRgb(); const soft = mix(A, 0.9); const line = mix(A, 0.7);
  const ink = [28, 28, 26]; const grey = [110, 110, 104];
  const stamp = new Date().toISOString().replace('T', ' ').slice(0, 16);

  // Header: logo, product name, title and subtitle on the left; meta lines on the right; accent rule under it.
  let y = M;
  if (logo) doc.addImage(logo, 'PNG', M, y, 13, 13);
  const tx = M + (logo ? 17 : 0);
  doc.setTextColor(...grey).setFont('helvetica', 'bold').setFontSize(7).text('LEDGER', tx, y + 2.6, { charSpace: 0.8 });
  doc.setTextColor(...ink).setFontSize(17).text(spec.title || '', tx, y + 8.6, { maxWidth: CW - 70 });
  if (spec.subtitle) doc.setTextColor(...grey).setFont('helvetica', 'normal').setFontSize(8.5).text(spec.subtitle, tx, y + 13.2, { maxWidth: CW - 70 });
  doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...grey);
  (spec.meta || []).slice(0, 4).forEach((m, i) => doc.text(m, W - M, y + 3 + i * 4, { align: 'right' }));
  y += 17;
  doc.setDrawColor(...A).setLineWidth(0.7).line(M, y, W - M, y);
  y += 5;

  // Key-figure boxes in rows.
  const tiles = spec.tiles || [];
  if (tiles.length) {
    const gap = 3; const tw = 44; const perRow = Math.max(1, Math.floor((CW + gap) / (tw + gap)));
    for (let i = 0; i < tiles.length; i += perRow) {
      const row = tiles.slice(i, i + perRow);
      const h = 7 + Math.max(...row.map(t => t.lines.length)) * 4.2 + 1.5;
      row.forEach((t, k) => {
        const x = M + k * (tw + gap);
        doc.setFillColor(...soft).setDrawColor(...line).setLineWidth(0.2).roundedRect(x, y, tw, h, 1.6, 1.6, 'FD');
        doc.setFont('helvetica', 'bold').setFontSize(6.5).setTextColor(...A).text(t.label.toUpperCase(), x + 2.5, y + 4, { charSpace: 0.3, maxWidth: tw - 5 });
        doc.setDrawColor(...line).line(x + 2.5, y + 5.3, x + tw - 2.5, y + 5.3);
        t.lines.forEach((l, j) => {
          const ly = y + 9.2 + j * 4.2;
          doc.setFont('helvetica', l.strong ? 'bold' : 'normal').setFontSize(8).setTextColor(...(l.strong ? ink : grey)).text(l.label, x + 2.5, ly);
          doc.setTextColor(...ink).text(String(l.value), x + tw - 2.5, ly, { align: 'right' });
        });
      });
      y += h + gap;
    }
    y += 1;
  }

  // Tables.
  (spec.sections || []).forEach(s => {
    if (s.title) {
      if (y > 262) { doc.addPage(); y = M + 6; }
      doc.setFont('helvetica', 'bold').setFontSize(10).setTextColor(...ink).text(s.title, M, y + 3);
      if (s.note) doc.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(...grey).text(s.note, W - M, y + 3, { align: 'right' });
      y += 5;
    }
    autoTable(doc, {
      startY: y, margin: { left: M, right: M, top: M + 6, bottom: 14 }, theme: 'plain',
      head: [s.columns.map(c => c.label)],
      body: s.rows.map(r => s.columns.map(c => r[c.key] ?? '')),
      foot: s.footer ? [s.columns.map(c => s.footer[c.key] ?? '')] : undefined,
      showFoot: 'lastPage',
      styles: { font: 'helvetica', fontSize: 7, cellPadding: { top: 0.9, bottom: 0.9, left: 1.5, right: 1.5 }, textColor: ink, overflow: 'linebreak', lineColor: [225, 225, 220], lineWidth: { bottom: 0.15 } },
      headStyles: { fillColor: A, textColor: 255, fontStyle: 'bold', fontSize: 6.5, cellPadding: { top: 1.4, bottom: 1.4, left: 1.6, right: 1.6 } },
      footStyles: { fillColor: soft, textColor: ink, fontStyle: 'bold', lineWidth: { top: 0.4 }, lineColor: A },
      alternateRowStyles: { fillColor: [247, 247, 244] },
      columnStyles: Object.fromEntries(s.columns.map((c, i) => [i, { halign: c.align === 'right' ? 'right' : 'left', cellWidth: c.width ? Number.parseFloat(c.width) * 0.2646 : 'auto' }])),
      didParseCell: d => {
        const col = s.columns[d.column.index];
        if (d.section === 'head' && col.align === 'right') d.cell.styles.halign = 'right';
        if (d.section === 'foot' && col.align === 'right') d.cell.styles.halign = 'right';
        const r = s.rows[d.row.index];
        if (d.section === 'body' && r && r._muted) d.cell.styles.textColor = grey;
        if (d.section === 'body' && r && r._strong) d.cell.styles.fontStyle = 'bold';
      }
    });
    y = doc.lastAutoTable.finalY + 6;
  });

  // Footer on every page: title and print time on the left, page x of y on the right.
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p += 1) {
    doc.setPage(p);
    if (p > 1) {
      if (logo) doc.addImage(logo, 'PNG', M, 6, 5, 5);
      doc.setFont('helvetica', 'bold').setFontSize(8).setTextColor(...A).text(spec.title || '', M + 7, 9.6);
    }
    doc.setDrawColor(...line).setLineWidth(0.2).line(M, 285, W - M, 285);
    doc.setFont('helvetica', 'normal').setFontSize(7).setTextColor(...grey);
    doc.text(`${spec.title || ''}   |   Printed ${stamp}`, M, 289);
    doc.text(`Page ${p} of ${pages}`, W - M, 289, { align: 'right' });
  }
  return doc;
}

// The PDF is built in memory and shown in a new tab through a temporary in-memory address (nothing is written to disk by
// the app); the browser's PDF viewer there offers Print and Download. The address is released after two minutes.
export default function PrintButton({ build, label = 'Open as PDF', disabled = false, size = 'lg' }) {
  const [busy, setBusy] = useState(false);
  const go = async () => {
    // Open the tab right away (inside the click) so a pop-up blocker allows it, then point it at the finished PDF.
    const tab = window.open('', '_blank');
    if (tab) tab.document.title = 'Preparing PDF...';
    setBusy(true);
    try {
      const spec = await build();
      const doc = await buildPdf(spec);
      const url = URL.createObjectURL(doc.output('blob'));
      if (tab) tab.location.href = url; else window.open(url, '_blank');
      setTimeout(() => URL.revokeObjectURL(url), 120000);
    } catch (e) {
      if (tab) tab.close();
      throw e;
    } finally { setBusy(false); }
  };
  return <IconButton icon="print" size={size} label={label} hint="Opens a styled PDF in a new tab, where you can print or download it. Nothing is saved on the server." disabled={disabled || busy} onClick={go} />;
}
