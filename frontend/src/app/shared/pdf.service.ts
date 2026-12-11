/*
 * Filename: pdf.service.ts
 * Project: Invoice Application
 * Author: Mahipal Singh
 * Website: https://www.mahipal.tech/
 * Purpose: Client-side A4 PDF generator using jsPDF and jspdf-autotable matching the Vyapar Tax Invoice layout.
 */

import { Injectable } from '@angular/core';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Bill } from '../core/models';
import { amountInWords } from './amount-in-words';
import { stateNameByCode } from './fy.util';
import { formatInr } from './inr.pipe';

interface HsnSummaryRow {
  hsn: string;
  taxable: number;
  rate: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
}

@Injectable({ providedIn: 'root' })
export class PdfService {
  private money(val: number): string {
    // Standard Helvetica in jsPDF lacks ₹ glyph; 'Rs.' ensures crisp rendering
    return `Rs. ${formatInr(val, false)}`;
  }

  private formatDateDDMMYYYY(isoDate: string): string {
    const raw = (isoDate || '').slice(0, 10);
    const parts = raw.split('-');
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return raw;
  }

  private formatStateLabel(code: string): string {
    return stateNameByCode(code).replace(' - ', '-');
  }

  private drawShopEmblem(doc: jsPDF, x: number, y: number, size: number, shopName: string): void {
    // Dark square badge with golden ring & initial matching the invoice style
    doc.setFillColor(14, 17, 22);
    doc.rect(x, y, size, size, 'F');

    const cx = x + size / 2;
    const cy = y + size / 2;
    doc.setDrawColor(214, 168, 72);
    doc.setLineWidth(0.7);
    doc.circle(cx, cy, size * 0.36, 'S');

    const initial = (shopName || 'P').replace(/^M\/S\s*/i, '').trim().charAt(0).toUpperCase() || 'P';
    doc.setTextColor(214, 168, 72);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.text(initial, cx, cy + 2.5, { align: 'center' });
    doc.setLineWidth(0.25);
  }

  private buildHsnSummary(bill: Bill): HsnSummaryRow[] {
    const map = new Map<string, HsnSummaryRow>();
    for (const item of bill.line_items) {
      const hsn = (item.hsn_sac || '').trim();
      const rate = Number(item.gst_rate || 0);
      const key = `${hsn}|${rate}`;
      const existing = map.get(key) ?? {
        hsn,
        taxable: 0,
        rate,
        cgst: 0,
        sgst: 0,
        igst: 0,
        totalTax: 0,
      };
      const cgst = Number(item.cgst_amount || 0);
      const sgst = Number(item.sgst_amount || 0);
      const igst = Number(item.igst_amount || 0);
      existing.taxable += Number(item.taxable_value || 0);
      existing.cgst += cgst;
      existing.sgst += sgst;
      existing.igst += igst;
      existing.totalTax += cgst + sgst + igst;
      map.set(key, existing);
    }
    return Array.from(map.values());
  }

  generateBillA4(bill: Bill, mode: 'download' | 'print' = 'download'): void {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = 10;
    const contentWidth = pageWidth - margin * 2;
    const borderColor: [number, number, number] = [100, 110, 125];
    const headerFill: [number, number, number] = [243, 244, 246];
    const textDark: [number, number, number] = [31, 41, 55];

    const title =
      bill.direction === 'bill_in'
        ? bill.is_gst
          ? 'Purchase Bill (GST)'
          : 'Purchase Bill'
        : bill.is_gst
          ? 'Tax Invoice'
          : 'Bill of Supply';

    // Top centered title outside outer box
    doc.setTextColor(55, 65, 81);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(title, pageWidth / 2, 13.5, { align: 'center' });

    if (bill.status === 'cancelled') {
      doc.setTextColor(185, 28, 28);
      doc.setFontSize(10);
      doc.text('CANCELLED', pageWidth - margin, 13.5, { align: 'right' });
    }

    doc.setDrawColor(...borderColor);
    doc.setLineWidth(0.25);

    // 1. Shop Header Box
    const shop = bill.shop_snapshot;
    const headerY = 17;
    const headerH = 29;
    doc.rect(margin, headerY, contentWidth, headerH);
    this.drawShopEmblem(doc, margin + 2.5, headerY + 2.5, 24, shop.shop_name);

    const textX = margin + 30;
    doc.setTextColor(...textDark);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15.5);
    doc.text(shop.shop_name || 'M/S Pankaj electrical & electronics', textX, headerY + 7.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    const addrLines = doc.splitTextToSize(shop.address || '', contentWidth - 34);
    doc.text(addrLines.slice(0, 2), textX, headerY + 12.5);

    const infoY1 = headerY + 20.5;
    const infoY2 = headerY + 25.5;
    const rightColX = margin + contentWidth * 0.62;

    doc.setFont('helvetica', 'normal');
    doc.text('Phone:', textX, infoY1);
    doc.setFont('helvetica', 'bold');
    doc.text(shop.phone || '-', textX + 12, infoY1);

    doc.setFont('helvetica', 'normal');
    doc.text('Email:', rightColX, infoY1);
    doc.setFont('helvetica', 'bold');
    doc.text(shop.email || '-', rightColX + 11, infoY1);

    if (bill.is_gst && shop.gstin) {
      doc.setFont('helvetica', 'normal');
      doc.text('GSTIN:', textX, infoY2);
      doc.setFont('helvetica', 'bold');
      doc.text(shop.gstin, textX + 12, infoY2);
    }

    doc.setFont('helvetica', 'normal');
    doc.text('State:', rightColX, infoY2);
    doc.setFont('helvetica', 'bold');
    doc.text(this.formatStateLabel(shop.state_code), rightColX + 11, infoY2);

    // 2. Bill To & Invoice Details Two-Column Row
    const partyY = headerY + headerH;
    const splitX = margin + contentWidth * 0.5;
    const halfW = contentWidth * 0.5;

    doc.setFillColor(...headerFill);
    doc.rect(margin, partyY, halfW, 6, 'FD');
    doc.rect(splitX, partyY, halfW, 6, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...textDark);
    doc.text(bill.direction === 'bill_in' ? 'Bill From (Supplier):' : 'Bill To:', margin + 2.5, partyY + 4.2);
    doc.text('Invoice Details:', splitX + 2.5, partyY + 4.2);

    const partyBodyY = partyY + 6;
    const partyBodyH = 16;
    doc.rect(margin, partyBodyY, halfW, partyBodyH);
    doc.rect(splitX, partyBodyY, halfW, partyBodyH);

    const party = bill.party_snapshot;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(party.name || 'Walk-in Customer', margin + 2.5, partyBodyY + 5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.text(`Contact No: ${party.phone || '-'}`, margin + 2.5, partyBodyY + 10);
    if (bill.is_gst && party.gstin) {
      doc.text(`GSTIN: ${party.gstin}`, margin + 2.5, partyBodyY + 14.3);
    } else if (party.address) {
      doc.text(party.address.slice(0, 52), margin + 2.5, partyBodyY + 14.3);
    }

    doc.setFont('helvetica', 'normal');
    doc.text('No:', splitX + 2.5, partyBodyY + 5);
    doc.setFont('helvetica', 'bold');
    doc.text(bill.bill_no, splitX + 11, partyBodyY + 5);

    doc.setFont('helvetica', 'normal');
    doc.text('Date:', splitX + 2.5, partyBodyY + 10);
    doc.setFont('helvetica', 'bold');
    doc.text(this.formatDateDDMMYYYY(bill.bill_date), splitX + 12, partyBodyY + 10);

    doc.setFont('helvetica', 'normal');
    doc.text(`Place of Supply: ${this.formatStateLabel(bill.place_of_supply)}`, splitX + 2.5, partyBodyY + 14.3);

    // 3. Items Table
    const tableStartY = partyBodyY + partyBodyH;
    const totalQty = bill.line_items.reduce((sum, l) => sum + Number(l.qty || 0), 0);

    const itemsHead = bill.is_gst
      ? [['#', 'Item name', 'HSN/ SAC', 'Quantity', 'Unit', 'Price/ Unit(Rs.)', 'GST(Rs.)', 'Amount(Rs.)']]
      : [['#', 'Item name', 'Quantity', 'Unit', 'Price/ Unit(Rs.)', 'Amount(Rs.)']];

    const itemsBody: Array<Array<string | number | { content: string; styles?: Record<string, unknown> }>> =
      bill.line_items.map((item, idx) => {
        const lineTax =
          Number(item.cgst_amount || 0) + Number(item.sgst_amount || 0) + Number(item.igst_amount || 0);
        if (bill.is_gst) {
          return [
            idx + 1,
            item.name,
            item.hsn_sac || '',
            item.qty,
            item.unit,
            this.money(item.unit_price),
            `${this.money(lineTax)} (${item.gst_rate}%)`,
            this.money(item.line_total ?? 0),
          ];
        }
        return [
          idx + 1,
          item.name,
          item.qty,
          item.unit,
          this.money(item.unit_price),
          this.money(item.line_total ?? 0),
        ];
      });

    // Total Row inside Items Table matching attached invoice
    if (bill.is_gst) {
      itemsBody.push([
        { content: '', styles: { fontStyle: 'bold' } },
        { content: 'Total', styles: { fontStyle: 'bold' } },
        '',
        { content: String(totalQty), styles: { fontStyle: 'bold', halign: 'right' } },
        '',
        '',
        { content: this.money(bill.tax_total), styles: { fontStyle: 'bold', halign: 'right' } },
        { content: this.money(bill.grand_total), styles: { fontStyle: 'bold', halign: 'right' } },
      ]);
    } else {
      itemsBody.push([
        '',
        { content: 'Total', styles: { fontStyle: 'bold' } },
        { content: String(totalQty), styles: { fontStyle: 'bold', halign: 'right' } },
        '',
        '',
        { content: this.money(bill.grand_total), styles: { fontStyle: 'bold', halign: 'right' } },
      ]);
    }

    autoTable(doc, {
      startY: tableStartY,
      margin: { left: margin, right: margin },
      head: itemsHead,
      body: itemsBody,
      theme: 'grid',
      tableLineColor: borderColor,
      tableLineWidth: 0.25,
      headStyles: {
        fillColor: headerFill,
        textColor: textDark,
        fontSize: 8.2,
        fontStyle: 'bold',
        lineColor: borderColor,
        lineWidth: 0.25,
      },
      styles: {
        fontSize: 8.1,
        cellPadding: 2,
        textColor: textDark,
        lineColor: borderColor,
        lineWidth: 0.25,
      },
      columnStyles: bill.is_gst
        ? {
            0: { cellWidth: 8, halign: 'center' },
            1: { cellWidth: 50 },
            2: { cellWidth: 20, halign: 'left' },
            3: { cellWidth: 16, halign: 'right' },
            4: { cellWidth: 14, halign: 'left' },
            5: { cellWidth: 26, halign: 'right' },
            6: { cellWidth: 30, halign: 'right' },
            7: { cellWidth: 26, halign: 'right' },
          }
        : {
            0: { cellWidth: 10, halign: 'center' },
            1: { cellWidth: 78 },
            2: { cellWidth: 22, halign: 'right' },
            3: { cellWidth: 20, halign: 'left' },
            4: { cellWidth: 30, halign: 'right' },
            5: { cellWidth: 30, halign: 'right' },
          },
    });

    let blockY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
    if (blockY > 210) {
      doc.addPage();
      blockY = 15;
    }

    // 4. Bottom Split Section: Left (Tax Summary) | Right (Totals, Amount in Words, Received/Balance)
    const leftW = 114;
    const rightX = margin + leftW;
    const rightW = contentWidth - leftW;
    let leftEndY = blockY;

    if (bill.is_gst) {
      doc.setFillColor(...headerFill);
      doc.rect(margin, blockY, leftW, 6, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.3);
      doc.setTextColor(...textDark);
      doc.text('Tax Summary:', margin + 2.5, blockY + 4.2);

      const hsnRows = this.buildHsnSummary(bill);
      const sumTaxable = hsnRows.reduce((s, r) => s + r.taxable, 0);
      const sumCgst = hsnRows.reduce((s, r) => s + r.cgst, 0);
      const sumSgst = hsnRows.reduce((s, r) => s + r.sgst, 0);
      const sumIgst = hsnRows.reduce((s, r) => s + r.igst, 0);
      const sumTotalTax = hsnRows.reduce((s, r) => s + r.totalTax, 0);

      const taxHead = bill.is_interstate
        ? [
            [
              { content: 'HSN/ SAC', rowSpan: 2, styles: { valign: 'middle' as const } },
              { content: 'Taxable amount (Rs.)', rowSpan: 2, styles: { valign: 'middle' as const, halign: 'right' as const } },
              { content: 'IGST', colSpan: 2, styles: { halign: 'center' as const } },
              { content: 'Total Tax (Rs.)', rowSpan: 2, styles: { valign: 'middle' as const, halign: 'right' as const } },
            ],
            [
              { content: 'Rate (%)', styles: { halign: 'right' as const } },
              { content: 'Amt (Rs.)', styles: { halign: 'right' as const } },
            ],
          ]
        : [
            [
              { content: 'HSN/ SAC', rowSpan: 2, styles: { valign: 'middle' as const } },
              { content: 'Taxable amount (Rs.)', rowSpan: 2, styles: { valign: 'middle' as const, halign: 'right' as const } },
              { content: 'CGST', colSpan: 2, styles: { halign: 'center' as const } },
              { content: 'SGST', colSpan: 2, styles: { halign: 'center' as const } },
              { content: 'Total Tax (Rs.)', rowSpan: 2, styles: { valign: 'middle' as const, halign: 'right' as const } },
            ],
            [
              { content: 'Rate (%)', styles: { halign: 'right' as const } },
              { content: 'Amt (Rs.)', styles: { halign: 'right' as const } },
              { content: 'Rate (%)', styles: { halign: 'right' as const } },
              { content: 'Amt (Rs.)', styles: { halign: 'right' as const } },
            ],
          ];

      const taxBody: Array<Array<string | number | { content: string; styles?: Record<string, unknown> }>> = hsnRows.map(
        (r) => {
          if (bill.is_interstate) {
            return [r.hsn || '', formatInr(r.taxable, false), r.rate, formatInr(r.igst, false), formatInr(r.totalTax, false)];
          }
          const halfRate = r.rate / 2;
          return [
            r.hsn || '',
            formatInr(r.taxable, false),
            halfRate,
            formatInr(r.cgst, false),
            halfRate,
            formatInr(r.sgst, false),
            formatInr(r.totalTax, false),
          ];
        }
      );

      if (bill.is_interstate) {
        taxBody.push([
          { content: 'TOTAL', styles: { fontStyle: 'bold' } },
          { content: formatInr(sumTaxable, false), styles: { fontStyle: 'bold', halign: 'right' } },
          '',
          { content: formatInr(sumIgst, false), styles: { fontStyle: 'bold', halign: 'right' } },
          { content: formatInr(sumTotalTax, false), styles: { fontStyle: 'bold', halign: 'right' } },
        ]);
      } else {
        taxBody.push([
          { content: 'TOTAL', styles: { fontStyle: 'bold' } },
          { content: formatInr(sumTaxable, false), styles: { fontStyle: 'bold', halign: 'right' } },
          '',
          { content: formatInr(sumCgst, false), styles: { fontStyle: 'bold', halign: 'right' } },
          '',
          { content: formatInr(sumSgst, false), styles: { fontStyle: 'bold', halign: 'right' } },
          { content: formatInr(sumTotalTax, false), styles: { fontStyle: 'bold', halign: 'right' } },
        ]);
      }

      autoTable(doc, {
        startY: blockY + 6,
        margin: { left: margin, right: pageWidth - rightX },
        head: taxHead,
        body: taxBody,
        theme: 'grid',
        tableLineColor: borderColor,
        tableLineWidth: 0.25,
        headStyles: {
          fillColor: [255, 255, 255],
          textColor: textDark,
          fontSize: 7.4,
          fontStyle: 'bold',
          lineColor: borderColor,
          lineWidth: 0.25,
          cellPadding: 1.5,
        },
        styles: {
          fontSize: 7.5,
          cellPadding: 1.5,
          textColor: textDark,
          lineColor: borderColor,
          lineWidth: 0.25,
        },
        columnStyles: bill.is_interstate
          ? {
              0: { cellWidth: 24 },
              1: { cellWidth: 32, halign: 'right' },
              2: { cellWidth: 16, halign: 'right' },
              3: { cellWidth: 20, halign: 'right' },
              4: { cellWidth: 22, halign: 'right' },
            }
          : {
              0: { cellWidth: 20 },
              1: { cellWidth: 24, halign: 'right' },
              2: { cellWidth: 12, halign: 'right' },
              3: { cellWidth: 16, halign: 'right' },
              4: { cellWidth: 12, halign: 'right' },
              5: { cellWidth: 15, halign: 'right' },
              6: { cellWidth: 15, halign: 'right' },
            },
      });

      leftEndY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
    } else {
      doc.setFillColor(...headerFill);
      doc.rect(margin, blockY, leftW, 6, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.3);
      doc.text('Payment & Bank Details:', margin + 2.5, blockY + 4.2);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      let infoY = blockY + 11;
      if (bill.paid_amount > 0 && bill.payment_mode) {
        doc.text(`Payment Mode: ${bill.payment_mode.toUpperCase()}`, margin + 2.5, infoY);
        infoY += 5;
        if (bill.transaction_id) {
          doc.text(`Transaction ID: ${bill.transaction_id}`, margin + 2.5, infoY);
          infoY += 5;
        }
      }
      if (shop.upi_id) {
        doc.text(`UPI ID: ${shop.upi_id}`, margin + 2.5, infoY);
        infoY += 5;
      }
      if (shop.bank_details) {
        const bankLines = doc.splitTextToSize(`Bank: ${shop.bank_details}`, leftW - 5);
        doc.text(bankLines, margin + 2.5, infoY);
        infoY += bankLines.length * 4.5;
      }
      leftEndY = Math.max(blockY + 26, infoY + 2);
    }

    // Right column inside the bottom split
    let ry = blockY;
    const labelX = rightX + 2.5;
    const colonX = rightX + 26;
    const valX = rightX + rightW - 2.5;

    const preRoundTotal = bill.subtotal + bill.tax_total + (bill.additional_charges || 0);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(...textDark);
    doc.text('Sub Total', labelX, ry + 4.5);
    doc.text(':', colonX, ry + 4.5);
    doc.text(this.money(preRoundTotal), valX, ry + 4.5, { align: 'right' });
    ry += 6.5;

    if (bill.round_off !== 0) {
      doc.text('Round Off', labelX, ry + 4);
      doc.text(':', colonX, ry + 4);
      doc.text(this.money(bill.round_off), valX, ry + 4, { align: 'right' });
      ry += 6;
    }

    // Highlighted Total bar
    doc.setFillColor(...headerFill);
    doc.rect(rightX, ry, rightW, 6.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.6);
    doc.text('Total', labelX, ry + 4.5);
    doc.text(':', colonX, ry + 4.5);
    doc.text(this.money(bill.grand_total), valX, ry + 4.5, { align: 'right' });
    ry += 6.5;

    // Invoice Amount in Words
    doc.setFillColor(...headerFill);
    doc.rect(rightX, ry, rightW, 5.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('Invoice Amount in Words:', labelX, ry + 3.9);
    ry += 5.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const wordsLines = doc.splitTextToSize(amountInWords(bill.grand_total), rightW - 5);
    doc.text(wordsLines, labelX, ry + 4.2);
    ry += wordsLines.length * 4 + 3;
    doc.line(rightX, ry, rightX + rightW, ry);

    // Received & Balance
    const due = Math.max(0, bill.grand_total - bill.paid_amount);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.text('Received', labelX, ry + 4.5);
    doc.text(':', colonX, ry + 4.5);
    doc.text(this.money(bill.paid_amount), valX, ry + 4.5, { align: 'right' });
    ry += 5.5;

    doc.text('Balance', labelX, ry + 4.2);
    doc.text(':', colonX, ry + 4.2);
    doc.setFont('helvetica', 'bold');
    doc.text(this.money(due), valX, ry + 4.2, { align: 'right' });
    ry += 6;

    if (bill.paid_amount > 0 && bill.payment_mode) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      const txText = bill.transaction_id ? ` | Txn: ${bill.transaction_id}` : '';
      doc.text(`Mode: ${bill.payment_mode.toUpperCase()}${txText}`, labelX, ry + 3);
      ry += 5;
    }

    const splitEndY = Math.max(leftEndY, ry);
    // Outer frame & vertical divider unifying both halves
    doc.rect(margin, blockY, leftW, splitEndY - blockY);
    doc.rect(rightX, blockY, rightW, splitEndY - blockY);

    // 5. Terms & Conditions Box
    const termsY = splitEndY + 2;
    doc.setFillColor(...headerFill);
    doc.rect(margin, termsY, contentWidth, 6, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.3);
    doc.text('Terms & Conditions:', margin + 2.5, termsY + 4.2);

    const termsText = shop.terms_and_conditions || 'Thanks for doing business with us!';
    const termsLines = doc.splitTextToSize(termsText, contentWidth - 5);
    const termsBodyH = Math.max(9, termsLines.length * 4.2 + 4);
    doc.rect(margin, termsY + 6, contentWidth, termsBodyH);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(termsLines, margin + 2.5, termsY + 10.5);

    // 6. Signatory Box (Bottom Right)
    const sigY = termsY + 6 + termsBodyH;
    const sigH = 26;
    doc.rect(splitX, sigY, halfW, sigH);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(`For ${shop.shop_name || 'M/S Pankaj electrical & electronics'}:`, splitX + 2.5, sigY + 5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text('Authorized Signatory', splitX + halfW / 2, sigY + sigH - 3, { align: 'center' });

    if (mode === 'print') {
      doc.autoPrint();
      const blobUrl = doc.output('bloburl');
      window.open(blobUrl, '_blank');
    } else {
      doc.save(`${bill.bill_no}.pdf`);
    }
  }
}
