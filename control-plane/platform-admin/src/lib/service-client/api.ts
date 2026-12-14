import "server-only";
import { callApi, type ApiResult } from "./index";
import type { components } from "./types.generated";

type S = components["schemas"];
export type User = S["User"];
export type Tenant = S["Tenant"];
export type Member = S["Member"];
export type Me = S["Me"];
export type UserPage = S["UserPage"];
export type TenantPage = S["TenantPage"];
export type MemberPage = S["MemberPage"];

export interface ListParams {
  q?: string;
  status?: string;
  page?: number;
  size?: number;
}

/** 页面（服务端）使用的类型化读取接口；写操作由浏览器经 /api/* 代理发起 */
export const getMe = (sid?: string): Promise<ApiResult<Me>> => callApi<Me>(sid, "GET", "/me");

export const listUsers = (sid: string | undefined, p: ListParams): Promise<ApiResult<UserPage>> =>
  callApi<UserPage>(sid, "GET", "/users", { query: { q: p.q, status: p.status, page: p.page, size: p.size } });

export const getUser = (sid: string | undefined, id: string): Promise<ApiResult<User>> => callApi<User>(sid, "GET", `/users/${id}`);

export const listUserTenants = (sid: string | undefined, id: string): Promise<ApiResult<Tenant[]>> =>
  callApi<Tenant[]>(sid, "GET", `/users/${id}/tenants`);

export const listTenants = (sid: string | undefined, p: ListParams): Promise<ApiResult<TenantPage>> =>
  callApi<TenantPage>(sid, "GET", "/tenants", { query: { q: p.q, status: p.status, page: p.page, size: p.size } });

export const getTenant = (sid: string | undefined, id: string): Promise<ApiResult<Tenant>> => callApi<Tenant>(sid, "GET", `/tenants/${id}`);

export const listMembers = (sid: string | undefined, id: string, p: Pick<ListParams, "page" | "size">): Promise<ApiResult<MemberPage>> =>
  callApi<MemberPage>(sid, "GET", `/tenants/${id}/members`, { query: { page: p.page, size: p.size } });
