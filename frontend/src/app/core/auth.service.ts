/*
 * Filename: auth.service.ts
 * Project: Invoice Application
 * Author: Mahipal Singh
 * Website: https://www.mahipal.tech/
 * Purpose: Authentication state management, JWT storage, role signals (admin/viewer), and shop setup/login calls.
 */

import { Injectable, computed, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthResponse, User } from './models';

const TOKEN_KEY = 'vyapar_auth_token';
const USER_KEY = 'vyapar_auth_user';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly apiUrl = environment.apiUrl;
  private readonly _user = signal<User | null>(this.loadStoredUser());
  private readonly _serverWaking = signal<boolean>(false);

  readonly user = this._user.asReadonly();
  readonly isLoggedIn = computed(() => this._user() !== null && !!this.getToken());
  readonly isAdmin = computed(() => this._user()?.role === 'admin');
  readonly isViewer = computed(() => this._user()?.role === 'viewer');
  readonly serverWaking = this._serverWaking.asReadonly();

  constructor(private http: HttpClient, private router: Router) {}

  setServerWaking(waking: boolean): void {
    this._serverWaking.set(waking);
  }

  getToken(): string | null {
    return localStorage.getItem(TOKEN_KEY);
  }

  private loadStoredUser(): User | null {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as User;
    } catch {
      return null;
    }
  }

  private persistSession(res: AuthResponse): void {
    localStorage.setItem(TOKEN_KEY, res.access_token);
    localStorage.setItem(USER_KEY, JSON.stringify(res.user));
    this._user.set(res.user);
  }

  getAuthStatus(): Observable<{ initialized: boolean }> {
    return this.http.get<{ initialized: boolean }>(`${this.apiUrl}/api/auth/status`);
  }

  setupShop(payload: Record<string, unknown>): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.apiUrl}/api/auth/setup`, payload)
      .pipe(tap((res) => this.persistSession(res)));
  }

  login(username: string, password: string): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.apiUrl}/api/auth/login`, { username, password })
      .pipe(tap((res) => this.persistSession(res)));
  }

  refreshMe(): Observable<{ user: User }> {
    return this.http.get<{ user: User }>(`${this.apiUrl}/api/auth/me`).pipe(
      tap((res) => {
        localStorage.setItem(USER_KEY, JSON.stringify(res.user));
        this._user.set(res.user);
      })
    );
  }

  logout(): void {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    this._user.set(null);
    this.router.navigate(['/login']);
  }
}
