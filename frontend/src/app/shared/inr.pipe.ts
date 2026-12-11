/*
 * Filename: inr.pipe.ts
 * Project: Invoice Application
 * Author: Mahipal Singh
 * Website: https://www.mahipal.tech/
 * Purpose: Indian Rupee (INR) formatting helper and Angular pipe using en-IN number grouping.
 */

import { Pipe, PipeTransform } from '@angular/core';

export function formatInr(value: number | string | null | undefined, includeSymbol = true): string {
  const num = Number(value ?? 0);
  if (Number.isNaN(num)) {
    return includeSymbol ? '₹0.00' : '0.00';
  }
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
  return includeSymbol ? `₹${formatted}` : formatted;
}

@Pipe({
  name: 'inr',
  standalone: true,
})
export class InrPipe implements PipeTransform {
  transform(value: number | string | null | undefined, includeSymbol = true): string {
    return formatInr(value, includeSymbol);
  }
}
