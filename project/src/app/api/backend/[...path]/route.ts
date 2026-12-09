
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ path: string[] }>;
};

async function proxyRequest(
  request: NextRequest,
  context: RouteContext
) {
  try { 
    const { path } = await context.params;

    const baseUrl = process.env.BE_API_URL;

    if (!baseUrl) {
      throw new Error("BE_API_URL belum dikonfigurasi");
    }

    const endpoint = path.map(encodeURIComponent).join("/");
    const url = `${baseUrl}/api/${endpoint}${request.nextUrl.search}`;

    const headers = new Headers();

    const cookie = request.headers.get("cookie");
    const contentType = request.headers.get("content-type");
    const authorization = request.headers.get("authorization");

    if (cookie) headers.set("cookie", cookie);
    if (contentType) headers.set("content-type", contentType);
    if (authorization) headers.set("authorization", authorization);

    const options: RequestInit = {
      method: request.method,
      headers,
      cache: "no-store",
    };

    if (!["GET", "HEAD"].includes(request.method)) {
      options.body = await request.text();
    }

console.log("PROXY TARGET:", url);
console.log("PROXY METHOD:", request.method);

    const response = await fetch(url, options);

    const responseHeaders = new Headers();
    const responseContentType = response.headers.get("content-type");

    if (responseContentType) {
      responseHeaders.set("content-type", responseContentType);
    }

    // Teruskan cookie dari BE ke browser melalui FE
    for (const cookie of response.headers.getSetCookie()) {
      responseHeaders.append("set-cookie", cookie);
    }

    return new NextResponse(await response.text(), {
      status: response.status,
      headers: responseHeaders,
    });
  } catch (error) {
    console.error("Backend Proxy Error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Tidak dapat terhubung ke backend",
      },
      { status: 502 }
    );
  }
}

export const GET = proxyRequest;
export const POST = proxyRequest;
export const PUT = proxyRequest;
export const PATCH = proxyRequest;
export const DELETE = proxyRequest;