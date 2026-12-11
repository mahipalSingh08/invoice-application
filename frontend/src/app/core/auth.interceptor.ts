/*
 * Filename: auth.interceptor.ts
 * Project: Invoice Application
 * Author: Mahipal Singh
 * Website: https://www.mahipal.tech/
 * Purpose: HTTP interceptor attaching Bearer JWT tokens and handling Render free-tier cold-start retries.
 */

import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, finalize, retry, throwError, timer } from 'rxjs';
import { AuthService } from './auth.service';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const token = auth.getToken();

  const authReq = token
    ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : req;

  const timerId = setTimeout(() => auth.setServerWaking(true), 2000);

  return next(authReq).pipe(
    retry({
      count: 1,
      delay: (error: HttpErrorResponse) => {
        // Retry once if Render free instance is cold-starting (network 0 or 502/503)
        if (error.status === 0 || error.status === 502 || error.status === 503) {
          auth.setServerWaking(true);
          return timer(2500);
        }
        return throwError(() => error);
      },
    }),
    catchError((err: HttpErrorResponse) => {
      if (err.status === 401 && !req.url.includes('/api/auth/login')) {
        auth.logout();
      }
      return throwError(() => err);
    }),
    finalize(() => {
      clearTimeout(timerId);
      auth.setServerWaking(false);
    })
  );
};
