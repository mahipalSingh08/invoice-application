/*
 * Filename: environment.prod.ts
 * Project: Invoice Application
 * Author: Mahipal Singh
 * Website: https://www.mahipal.tech/
 * Purpose: Production environment configuration pointing Angular to the deployed Render backend URL.
 */

export const environment = {
  production: true,
  // Replace with your deployed Render backend URL before deploying to Vercel
  apiUrl: 'https://invoice-application-01dq.onrender.com',
  // frontend url: https://invoice-application-rust.vercel.app
};
