import { describe, expect, test } from "vitest";
import { NodeResponse } from "../src/adapters/_node/response.ts";

describe("NodeResponse._mergeHeaders", () => {
  test("preserves raw string, Uint8Array, and ArrayBuffer bodies without materializing ReadableStream", () => {
    const overrides = new Headers({ "x-added": "yes" });

    const strRes = new NodeResponse("hello", {
      status: 201,
      statusText: "Created",
      headers: { "x-orig": "1" },
    });
    const strMerged = strRes._mergeHeaders(overrides);
    const strNode = strMerged._toNodeResponse();
    expect(strNode.status).toBe(201);
    expect(strNode.statusText).toBe("Created");
    expect(strNode.body).toBe("hello");
    expect(typeof strNode.body).toBe("string");

    const bytes = new Uint8Array([1, 2, 3, 4]);
    const bytesRes = new NodeResponse(bytes, { headers: { "x-orig": "1" } });
    const bytesNode = bytesRes._mergeHeaders(overrides)._toNodeResponse();
    expect(bytesNode.body).toBe(bytes);
    expect(bytesNode.body).toBeInstanceOf(Uint8Array);

    const ab = new Uint8Array([5, 6, 7]).buffer;
    const abRes = new NodeResponse(ab);
    const abNode = abRes._mergeHeaders(overrides)._toNodeResponse();
    expect(abNode.body).toBeInstanceOf(Uint8Array);
    expect(abNode.body).not.toBeInstanceOf(ReadableStream);
    expect([...(abNode.body as Uint8Array)]).toEqual([5, 6, 7]);
  });

  test("handles overrides and appends set-cookie without mutating original", () => {
    const baseHeaders = new Headers();
    baseHeaders.set("x-keep", "orig");
    baseHeaders.set("x-override", "old");
    baseHeaders.append("set-cookie", "a=1; Path=/");

    const shared = new NodeResponse("body", { status: 200, headers: baseHeaders });

    const req1Headers = new Headers();
    req1Headers.set("x-override", "new1");
    req1Headers.append("set-cookie", "b=2; Path=/");
    const res1 = shared._mergeHeaders(req1Headers);

    const req2Headers = new Headers();
    req2Headers.set("x-override", "new2");
    req2Headers.append("set-cookie", "c=3; Path=/");
    const res2 = shared._mergeHeaders(req2Headers);

    expect(res1.headers.get("x-keep")).toBe("orig");
    expect(res1.headers.get("x-override")).toBe("new1");
    expect(res1.headers.getSetCookie()).toEqual(["a=1; Path=/", "b=2; Path=/"]);

    expect(res2.headers.get("x-keep")).toBe("orig");
    expect(res2.headers.get("x-override")).toBe("new2");
    expect(res2.headers.getSetCookie()).toEqual(["a=1; Path=/", "c=3; Path=/"]);

    // Original stays unmutated and reusable
    expect(shared.headers.get("x-override")).toBe("old");
    expect(shared.headers.getSetCookie()).toEqual(["a=1; Path=/"]);
    expect(res1._toNodeResponse().body).toBe("body");
    expect(res2._toNodeResponse().body).toBe("body");
    expect(shared._toNodeResponse().body).toBe("body");
  });

  test("supports nullBody option and already-materialized responses", async () => {
    const res = new NodeResponse("hello", { headers: { "x-a": "1" } });
    const headNode = res._mergeHeaders({ "x-b": "2" }, { nullBody: true })._toNodeResponse();
    expect(headNode.body).toBeUndefined();
    expect(headNode.headers).toContain("x-a");
    expect(headNode.headers).toContain("x-b");

    // Materialize native Response first via .body
    const materialized = new NodeResponse("streamed", { headers: { "x-orig": "1" } });
    expect(materialized.body).toBeInstanceOf(ReadableStream);
    const merged = materialized._mergeHeaders([
      ["X-Added", "2"],
      ["Set-Cookie", "s=1"],
    ]);
    expect(merged.headers.get("x-orig")).toBe("1");
    expect(merged.headers.get("x-added")).toBe("2");
    expect(merged.headers.getSetCookie()).toEqual(["s=1"]);
    expect(await merged.text()).toBe("streamed");
  });
});
