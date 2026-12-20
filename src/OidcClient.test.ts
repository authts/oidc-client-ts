// Copyright (c) Brock Allen & Dominick Baier. All rights reserved.
// Licensed under the Apache License, Version 2.0. See LICENSE in the project root for license information.

import { CryptoUtils, JwtUtils, URL_STATE_DELIMITER } from "./utils";
import { ErrorResponse } from "./errors";
import type { JwtClaims } from "./Claims";
import { OidcClient } from "./OidcClient";
import { type ExtraHeader, type OidcClientSettings, OidcClientSettingsStore } from "./OidcClientSettings";
import { SigninState } from "./SigninState";
import { State } from "./State";
import { SigninRequest } from "./SigninRequest";
import { SignoutRequest } from "./SignoutRequest";
import { SignoutResponse } from "./SignoutResponse";
import { RefreshState } from "./RefreshState";
import { SigninResponse } from "./SigninResponse";
import type { UserProfile } from "./User";
import { IndexedDbDPoPStore } from "./IndexedDbDPoPStore";
import { ErrorDPoPNonce } from "./errors/ErrorDPoPNonce";
import { DPoPState } from "./DPoPStore";
import { fail } from "assert";
import { describe, beforeEach, afterEach, vi, it, expect } from "vitest";

describe("OidcClient", () => {
    let subject: OidcClient;

    beforeEach(() => {
        subject = new OidcClient({
            authority: "authority",
            client_id: "client",
            redirect_uri: "redirect",
            post_logout_redirect_uri: "http://app",
        });
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe("constructor", () => {
        it("should expose settings", () => {
            // assert
            expect(subject.settings).not.toBeNull();
            expect(subject.settings.client_id).toEqual("client");
        });
    });

    describe("settings", () => {

        it("should be OidcClientSettings", () => {
            // assert
            expect(subject.settings).toBeInstanceOf(OidcClientSettingsStore);
        });
    });

    describe("createSigninRequest", () => {

        it("should return SigninRequest", async () => {
            // arrange
            const args = {
                redirect_uri: "redirect",
                response_type: "code",
                scope: "scope",
            };
            vi.spyOn(subject.metadataService, "getAuthorizationEndpoint").mockImplementation(() => Promise.resolve("http://sts/authorize"));

            // act
            const request = await subject.createSigninRequest(args);

            // assert
            expect(request).toBeInstanceOf(SigninRequest);
        });

        it("should pass params to SigninRequest", async () => {
            // arrange
            vi.spyOn(subject.metadataService, "getAuthorizationEndpoint").mockImplementation(() => Promise.resolve("http://sts/authorize"));

            // act
            const request = await subject.createSigninRequest({
                state: "foo",
                response_type: "code",
                response_mode: "fragment",
                scope: "baz",
                redirect_uri: "quux",
                prompt: "p",
                display: "d",
                max_age: 42,
                ui_locales: "u",
                id_token_hint: "ith",
                login_hint: "lh",
                acr_values: "av",
                resource: "res",
                request: "req",
                request_uri: "req_uri",
                nonce: "rnd",
                url_state: "url_state",
            });

            // assert
            expect(request.state.data).toEqual("foo");
            const url = request.url;
            expect(url).toContain("http://sts/authorize");
            expect(url).toContain("response_type=code");
            expect(url).toContain("scope=baz");
            expect(url).toContain("redirect_uri=quux");
            expect(url).toContain("prompt=p");
            expect(url).toContain("display=d");
            expect(url).toContain("max_age=42");
            expect(url).toContain("ui_locales=u");
            expect(url).toContain("id_token_hint=ith");
            expect(url).toContain("login_hint=lh");
            expect(url).toContain("acr_values=av");
            expect(url).toContain("resource=res");
            expect(url).toContain("request=req");
            expect(url).toContain("request_uri=req_uri");
            expect(url).toContain("response_mode=fragment");
            expect(url).toContain("nonce=rnd");
            expect(url.match(/state=.*%3Burl_state/)).toBeTruthy();
        });

        it("should pass state in place of data to SigninRequest", async () => {
            // arrange
            vi.spyOn(subject.metadataService, "getAuthorizationEndpoint").mockImplementation(() => Promise.resolve("http://sts/authorize"));

            // act
            const request = await subject.createSigninRequest({
                state: "foo",
                response_type: "code",
                scope: "baz",
                redirect_uri: "quux",
                prompt: "p",
                display: "d",
                max_age: 42,
                ui_locales: "u",
                id_token_hint: "ith",
                login_hint: "lh",
                acr_values: "av",
                resource: "res",
                url_state: "url_state",
            });

            // assert
            expect(request.state.data).toEqual("foo");
            const url = request.url;
            expect(url).toContain("http://sts/authorize");
            expect(url).toContain("response_type=code");
            expect(url).toContain("scope=baz");
            expect(url).toContain("redirect_uri=quux");
            expect(url).toContain("prompt=p");
            expect(url).toContain("display=d");
            expect(url).toContain("max_age=42");
            expect(url).toContain("ui_locales=u");
            expect(url).toContain("id_token_hint=ith");
            expect(url).toContain("login_hint=lh");
            expect(url).toContain("acr_values=av");
            expect(url).toContain("resource=res");
            expect(url.match(/state=.*%3Burl_state/)).toBeTruthy();
        });

        it("should exclude scope from SigninRequest if omitScopeWhenRequesting is true", async () => {
            // arrange
            vi.spyOn(subject.metadataService, "getAuthorizationEndpoint").mockImplementation(() => Promise.resolve("http://sts/authorize"));

            // act
            const request = await subject.createSigninRequest({
                state: "foo",
                response_type: "code",
                scope: "baz",
                redirect_uri: "quux",
                prompt: "p",
                display: "d",
                max_age: 42,
                ui_locales: "u",
                id_token_hint: "ith",
                login_hint: "lh",
                acr_values: "av",
                resource: "res",
                url_state: "url_state",
                omitScopeWhenRequesting: true,
            });

            // assert
            expect(request.state.data).toEqual("foo");
            const url = request.url;
            expect(url).not.toContain("scope");
        });

        it("should fail if implicit flow requested", async () => {
            // arrange
            const args = {
                redirect_uri: "redirect",
                scope: "scope",
                response_type: "id_token",
            };

            // act
            try {
                await subject.createSigninRequest(args);
                fail("should not come here");
            }
            catch (err) {
                expect(err).toBeInstanceOf(Error);
                expect((err as Error).message).toContain("Only the Authorization Code flow");
            }
        });

        it("should fail if metadata fails", async () => {
            // arrange
            const args = {
                redirect_uri: "redirect",
                response_type: "code",
                scope: "scope",
            };
            vi.spyOn(subject.metadataService, "getAuthorizationEndpoint").mockRejectedValue(new Error("test"));

            // act
            try {
                await subject.createSigninRequest(args);
                fail("should not come here");
            }
            catch (err) {
                expect(err).toBeInstanceOf(Error);
                expect((err as Error).message).toContain("test");
            }
        });

        it("should fail if setting state into store fails", async () => {
            // arrange
            const args = {
                redirect_uri: "redirect",
                response_type: "code",
                scope: "scope",
            };
            vi.spyOn(subject.metadataService, "getAuthorizationEndpoint").mockImplementation(() => Promise.resolve("http://sts/authorize"));
            vi.spyOn(subject.settings.stateStore, "set").mockRejectedValue(new Error("foo"));

            // act
            try {
                await subject.createSigninRequest(args);
                fail("should not come here");
            }
            catch (err) {
                expect(err).toBeInstanceOf(Error);
                expect((err as Error).message).toContain("foo");
            }
        });

        it("should store state", async () => {
            // arrange
            const args = {
                redirect_uri: "redirect",
                response_type: "code",
                scope: "scope",
            };
            vi.spyOn(subject.metadataService, "getAuthorizationEndpoint").mockImplementation(() => Promise.resolve("http://sts/authorize"));
            const setMock = vi.spyOn(subject.settings.stateStore, "set").mockImplementation(() => Promise.resolve());

            // act
            await subject.createSigninRequest(args);

            // assert
            expect(setMock).toHaveBeenCalled();
        });

        describe("pushed authorization requests (RFC 9126)", () => {
            it.each([
                {
                    usePar: undefined,
                    requirePar: false,
                    parEndpoint: undefined,
                    expected: "standard",
                },
                {
                    usePar: undefined,
                    requirePar: false,
                    parEndpoint: "http://sts/par",
                    expected: "standard",
                },
                {
                    usePar: undefined,
                    requirePar: true,
                    parEndpoint: "http://sts/par",
                    expected: "par",
                },
                {
                    usePar: undefined,
                    requirePar: true,
                    parEndpoint: undefined,
                    expected: "throw",
                },
                {
                    usePar: true,
                    requirePar: false,
                    parEndpoint: "http://sts/par",
                    expected: "par",
                },
                {
                    usePar: true,
                    requirePar: false,
                    parEndpoint: undefined,
                    expected: "throw",
                },
                {
                    usePar: false,
                    requirePar: false,
                    parEndpoint: "http://sts/par",
                    expected: "standard",
                },
                {
                    usePar: false,
                    requirePar: true,
                    parEndpoint: "http://sts/par",
                    expected: "throw",
                },
            ])("decision matrix: usePar=$usePar, requirePar=$requirePar, endpoint=$parEndpoint -> $expected", async ({
                usePar,
                requirePar,
                parEndpoint,
                expected,
            }) => {
                // arrange
                vi.mocked(fetch).mockReset();
                const client = new OidcClient({
                    authority: "http://sts",
                    client_id: "client",
                    redirect_uri: "http://app/cb",
                    usePushedAuthorizationRequests: usePar,
                    metadata: {
                        issuer: "http://sts",
                        authorization_endpoint: "http://sts/authorize",
                        pushed_authorization_request_endpoint: parEndpoint,
                        require_pushed_authorization_requests: requirePar,
                    },
                });
                const setSpy = vi.spyOn(client.settings.stateStore, "set");

                if (expected === "par") {
                    vi.mocked(fetch).mockResolvedValueOnce({
                        status: 201,
                        ok: true,
                        headers: new Headers({ "Content-Type": "application/json" }),
                        text: () => Promise.resolve(JSON.stringify({
                            request_uri: "urn:ietf:params:oauth:request_uri:pushed-1",
                            expires_in: 60,
                        })),
                    } as Response);

                    const req = await client.createSigninRequest({
                        extraQueryParams: { custom: "1" },
                    });

                    expect(fetch).toHaveBeenCalledTimes(1);
                    expect(req.url).toBe("http://sts/authorize?client_id=client&request_uri=urn%3Aietf%3Aparams%3Aoauth%3Arequest_uri%3Apushed-1");
                    expect(setSpy).toHaveBeenCalledTimes(1);
                } else if (expected === "standard") {
                    const req = await client.createSigninRequest({
                        extraQueryParams: { custom: "1" },
                    });

                    expect(fetch).not.toHaveBeenCalled();
                    expect(req.url).toContain("response_type=code");
                    expect(req.url).toContain("custom=1");
                    expect(setSpy).toHaveBeenCalledTimes(1);
                } else {
                    await expect(client.createSigninRequest({}))
                        .rejects.toThrow(Error);
                    expect(fetch).not.toHaveBeenCalled();
                    expect(setSpy).not.toHaveBeenCalled();
                }
            });

            it("should not write state to stateStore when PAR POST fails", async () => {
                // arrange
                vi.mocked(fetch).mockReset();
                const client = new OidcClient({
                    authority: "http://sts",
                    client_id: "client",
                    redirect_uri: "http://app/cb",
                    usePushedAuthorizationRequests: true,
                    metadata: {
                        authorization_endpoint: "http://sts/authorize",
                        pushed_authorization_request_endpoint: "http://sts/par",
                    },
                });
                const setSpy = vi.spyOn(client.settings.stateStore, "set");

                vi.mocked(fetch).mockResolvedValueOnce({
                    status: 400,
                    statusText: "Bad Request",
                    ok: false,
                    headers: new Headers({ "Content-Type": "application/json" }),
                    text: () => Promise.resolve(JSON.stringify({
                        error: "invalid_request",
                        error_description: "Invalid redirect_uri",
                    })),
                } as Response);

                // act & assert
                await expect(client.createSigninRequest({}))
                    .rejects.toBeInstanceOf(ErrorResponse);
                expect(setSpy).not.toHaveBeenCalled();
            });

            it("should skip PAR POST when caller explicitly passes args.request_uri", async () => {
                // arrange
                vi.mocked(fetch).mockReset();
                const client = new OidcClient({
                    authority: "http://sts",
                    client_id: "client",
                    redirect_uri: "http://app/cb",
                    usePushedAuthorizationRequests: true,
                    metadata: {
                        authorization_endpoint: "http://sts/authorize",
                        pushed_authorization_request_endpoint: "http://sts/par",
                        require_pushed_authorization_requests: true,
                    },
                });

                // act
                const req = await client.createSigninRequest({
                    request_uri: "urn:ietf:params:oauth:request_uri:pre-registered",
                });

                // assert
                expect(fetch).not.toHaveBeenCalled();
                expect(req.url).toContain("request_uri=urn%3Aietf%3Aparams%3Aoauth%3Arequest_uri%3Apre-registered");
            });

            it("should reject when extraQueryParams contains request_uri during PAR push", async () => {
                // arrange
                vi.mocked(fetch).mockReset();
                const client = new OidcClient({
                    authority: "http://sts",
                    client_id: "client",
                    redirect_uri: "http://app/cb",
                    usePushedAuthorizationRequests: true,
                    metadata: {
                        authorization_endpoint: "http://sts/authorize",
                        pushed_authorization_request_endpoint: "http://sts/par",
                    },
                });
                const setSpy = vi.spyOn(client.settings.stateStore, "set");

                // act & assert
                await expect(client.createSigninRequest({
                    extraQueryParams: { request_uri: "urn:forbidden" },
                })).rejects.toThrow(/request_uri/);
                expect(fetch).not.toHaveBeenCalled();
                expect(setSpy).not.toHaveBeenCalled();
            });

            it("should not shorten SigninState staleness TTL based on PAR expires_in", async () => {
                // arrange
                vi.mocked(fetch).mockReset();
                const nowSpy = vi.spyOn(Date, "now");
                const t0 = 1_700_000_000_000;
                nowSpy.mockReturnValue(t0);

                const client = new OidcClient({
                    authority: "http://sts",
                    client_id: "client",
                    redirect_uri: "http://app/cb",
                    staleStateAgeInSeconds: 900,
                    usePushedAuthorizationRequests: true,
                    metadata: {
                        authorization_endpoint: "http://sts/authorize",
                        pushed_authorization_request_endpoint: "http://sts/par",
                    },
                });

                vi.mocked(fetch).mockResolvedValueOnce({
                    status: 201,
                    ok: true,
                    headers: new Headers({ "Content-Type": "application/json" }),
                    text: () => Promise.resolve(JSON.stringify({
                        request_uri: "urn:ietf:params:oauth:request_uri:short-ttl",
                        expires_in: 5,
                    })),
                } as Response);

                const req = await client.createSigninRequest({});

                // Advance clock by 30 seconds (past PAR expires_in=5s, within staleStateAgeInSeconds=900s)
                nowSpy.mockReturnValue(t0 + 30_000);
                await client.clearStaleState();

                // act
                const { state } = await client.readSigninResponseState(
                    `http://app/cb?code=abc&state=${req.state.id}`,
                );

                // assert
                expect(state.id).toBe(req.state.id);
            });

            it("should attach DPoP header with stripped htu, retry once on use_dpop_nonce, and fail if retry also returns use_dpop_nonce", async () => {
                // arrange
                vi.mocked(fetch).mockReset();
                const dpopStore = new IndexedDbDPoPStore();
                const client = new OidcClient({
                    authority: "http://sts",
                    client_id: "dpop_par_client",
                    redirect_uri: "http://app/cb",
                    usePushedAuthorizationRequests: true,
                    dpop: {
                        bind_authorization_code: true,
                        store: dpopStore,
                    },
                    metadata: {
                        authorization_endpoint: "http://sts/authorize",
                        pushed_authorization_request_endpoint: "http://sts/par?foo=1#frag",
                        token_endpoint: "http://sts/token",
                    },
                });

                const generateProofSpy = vi.spyOn(CryptoUtils, "generateDPoPProof");

                // 1st attempt: 400 use_dpop_nonce; 2nd attempt: 201 Created
                vi.mocked(fetch)
                    .mockResolvedValueOnce({
                        status: 400,
                        statusText: "Bad Request",
                        ok: false,
                        headers: new Headers({
                            "Content-Type": "application/json",
                            "DPoP-Nonce": "server-nonce-1",
                        }),
                        text: () => Promise.resolve(JSON.stringify({ error: "use_dpop_nonce" })),
                    } as Response)
                    .mockResolvedValueOnce({
                        status: 201,
                        ok: true,
                        headers: new Headers({
                            "Content-Type": "application/json",
                            "DPoP-Nonce": "server-nonce-2",
                        }),
                        text: () => Promise.resolve(JSON.stringify({
                            request_uri: "urn:ietf:params:oauth:request_uri:dpop-ok",
                            expires_in: 60,
                        })),
                    } as Response);

                // act
                const req = await client.createSigninRequest({});

                // assert
                expect(fetch).toHaveBeenCalledTimes(2);
                expect(generateProofSpy).toHaveBeenNthCalledWith(1, expect.objectContaining({
                    url: "http://sts/par",
                    httpMethod: "POST",
                    nonce: undefined,
                }));
                expect(generateProofSpy).toHaveBeenNthCalledWith(2, expect.objectContaining({
                    url: "http://sts/par",
                    httpMethod: "POST",
                    nonce: "server-nonce-1",
                }));
                expect(req.url).not.toContain("dpop_jkt");
                const parBody = vi.mocked(fetch).mock.calls[1][1]?.body as URLSearchParams;
                expect(parBody.get("dpop_jkt")).toBeTruthy();
                const storedDpop = await dpopStore.get("dpop_par_client");
                expect(storedDpop.nonce).toBe("server-nonce-2");

                // Verify double use_dpop_nonce failure throws ErrorResponse and does not write state
                vi.mocked(fetch)
                    .mockResolvedValueOnce({
                        status: 400,
                        ok: false,
                        headers: new Headers({
                            "Content-Type": "application/json",
                            "DPoP-Nonce": "server-nonce-3",
                        }),
                        text: () => Promise.resolve(JSON.stringify({ error: "use_dpop_nonce" })),
                    } as Response)
                    .mockResolvedValueOnce({
                        status: 400,
                        ok: false,
                        headers: new Headers({
                            "Content-Type": "application/json",
                            "DPoP-Nonce": "server-nonce-4",
                        }),
                        text: () => Promise.resolve(JSON.stringify({ error: "use_dpop_nonce" })),
                    } as Response);

                const setSpy = vi.spyOn(client.settings.stateStore, "set");
                await expect(client.createSigninRequest({}))
                    .rejects.toMatchObject({
                        name: "ErrorResponse",
                        error: "use_dpop_nonce",
                    });
                expect(setSpy).not.toHaveBeenCalled();
            });

            it("should surface ErrorResponse (not ErrorDPoPNonce) without retrying when settings.dpop is undefined and PAR 4xx carries DPoP-Nonce header", async () => {
                // arrange
                vi.mocked(fetch).mockReset();
                const client = new OidcClient({
                    authority: "http://sts",
                    client_id: "client",
                    redirect_uri: "http://app/cb",
                    usePushedAuthorizationRequests: true,
                    metadata: {
                        authorization_endpoint: "http://sts/authorize",
                        pushed_authorization_request_endpoint: "http://sts/par",
                    },
                });
                const setSpy = vi.spyOn(client.settings.stateStore, "set");

                vi.mocked(fetch).mockResolvedValueOnce({
                    status: 400,
                    statusText: "Bad Request",
                    ok: false,
                    headers: new Headers({
                        "Content-Type": "application/json",
                        "DPoP-Nonce": "unsolicited-server-nonce",
                    }),
                    text: () => Promise.resolve(JSON.stringify({
                        error: "invalid_request",
                        error_description: "Invalid redirect_uri",
                    })),
                } as Response);

                // act
                let caught: unknown;
                try {
                    await client.createSigninRequest({});
                } catch (err) {
                    caught = err;
                }

                // assert
                expect(fetch).toHaveBeenCalledTimes(1);
                expect(setSpy).not.toHaveBeenCalled();
                expect(caught).toBeInstanceOf(ErrorResponse);
                expect(caught).not.toBeInstanceOf(ErrorDPoPNonce);
                expect(caught).toMatchObject({
                    name: "ErrorResponse",
                    error: "invalid_request",
                    error_description: "Invalid redirect_uri",
                });
            });

            it("should throw descriptive Invalid pushed authorization response error (not TypeError) when PAR 201 body is JSON null", async () => {
                // arrange
                vi.mocked(fetch).mockReset();
                const client = new OidcClient({
                    authority: "http://sts",
                    client_id: "client",
                    redirect_uri: "http://app/cb",
                    usePushedAuthorizationRequests: true,
                    metadata: {
                        authorization_endpoint: "http://sts/authorize",
                        pushed_authorization_request_endpoint: "http://sts/par",
                    },
                });
                const setSpy = vi.spyOn(client.settings.stateStore, "set");

                vi.mocked(fetch).mockResolvedValueOnce({
                    status: 201,
                    ok: true,
                    headers: new Headers({ "Content-Type": "application/json" }),
                    text: () => Promise.resolve("null"),
                } as Response);

                // act
                let caught: unknown;
                try {
                    await client.createSigninRequest({});
                } catch (err) {
                    caught = err;
                }

                // assert
                expect(setSpy).not.toHaveBeenCalled();
                expect(caught).toBeInstanceOf(Error);
                expect(caught).not.toBeInstanceOf(TypeError);
                expect((caught as Error).message).toMatch(/Invalid pushed authorization response/);
            });
        });
    });

    describe("readSigninResponseState", () => {

        it("should fail if no state on response", async () => {
            // arrange
            vi.spyOn(subject.settings.stateStore, "get").mockImplementation(() => Promise.resolve("state"));

            // act
            try {
                await subject.readSigninResponseState("http://app/cb");
                fail("should not come here");
            }
            catch (err) {
                expect(err).toBeInstanceOf(Error);
                expect((err as Error).message).toContain("state");
            }
        });

        it("should fail if storage fails", async () => {
            // arrange
            vi.spyOn(subject.settings.stateStore, "get").mockRejectedValue(new Error("fail"));

            // act
            try {
                await subject.readSigninResponseState("http://app/cb?state=state");
                fail("should not come here");
            }
            catch (err) {
                expect(err).toBeInstanceOf(Error);
                expect((err as Error).message).toContain("fail");
            }
        });

        it("should deserialize stored state and return state and response", async () => {
            // arrange
            const item = await SigninState.create({
                id: "1",
                authority: "authority",
                client_id: "client",
                redirect_uri: "http://app/cb",
                scope: "scope",
                request_type: "type",
            });
            vi.spyOn(subject.settings.stateStore, "get").mockImplementation(() => Promise.resolve(item.toStorageString()));

            // act
            const { state, response } = await subject.readSigninResponseState("http://app/cb?state=1");

            // assert
            expect(state.id).toEqual("1");
            expect(state.authority).toEqual("authority");
            expect(state.client_id).toEqual("client");
            expect(state.request_type).toEqual("type");
            expect(response.state).toEqual("1");
        });
    });

    describe("processSigninResponse", () => {
        it("should fail if no state on response", async () => {
            // arrange
            vi.spyOn(subject.settings.stateStore, "get").mockImplementation(() => Promise.resolve("state"));

            // act
            try {
                await subject.processSigninResponse("http://app/cb");
                fail("should not come here");
            }
            catch (err) {
                expect(err).toBeInstanceOf(Error);
                expect((err as Error).message).toContain("state");
            }
        });

        it("should fail if storage fails", async () => {
            // arrange
            vi.spyOn(subject.settings.stateStore, "remove").mockRejectedValue(new Error("fail"));

            // act
            try {
                await subject.processSigninResponse("http://app/cb?state=state");
                fail("should not come here");
            }
            catch (err) {
                expect(err).toBeInstanceOf(Error);
                expect((err as Error).message).toContain("fail");
            }
        });

        it("should deserialize stored state and call validator", async () => {
            // arrange
            const item = await SigninState.create({
                id: "1",
                authority: "authority",
                client_id: "client",
                redirect_uri: "http://app/cb",
                scope: "scope",
                request_type: "type",
            });
            vi.spyOn(subject.settings.stateStore, "remove")
                .mockImplementation(async () => item.toStorageString());
            const validateSigninResponseMock = vi.spyOn(subject["_validator"], "validateSigninResponse")
                .mockResolvedValue();

            // act
            const response = await subject.processSigninResponse("http://app/cb?state=1");

            // assert
            expect(validateSigninResponseMock).toHaveBeenCalledWith(response, item, undefined);
        });

        it("should pass on extraHeaders if supplied", async () => {
            // arrange
            const item = await SigninState.create({
                id: "1",
                authority: "authority",
                client_id: "client",
                redirect_uri: "http://app/cb",
                scope: "scope",
                request_type: "type",
            });

            const extraHeaders: Record<string, ExtraHeader> = { "foo": "bar" };

            vi.spyOn(subject.settings.stateStore, "remove")
                .mockImplementation(async () => item.toStorageString());
            const validateSigninResponseMock = vi.spyOn(subject["_validator"], "validateSigninResponse")
                .mockResolvedValue();

            // act
            const response = await subject.processSigninResponse("http://app/cb?state=1", extraHeaders);

            // assert
            expect(validateSigninResponseMock).toHaveBeenCalledWith(response, item, extraHeaders);
        });

        it("should pass DPoP extraHeader if enabled", async () => {
            subject = new OidcClient({
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                post_logout_redirect_uri: "http://app",
                dpop: {
                    bind_authorization_code: false,
                    store: new IndexedDbDPoPStore(),
                },
            });

            // arrange
            const item = await SigninState.create({
                id: "1",
                authority: "authority",
                client_id: "client",
                redirect_uri: "http://app/cb",
                scope: "scope",
                request_type: "type",
            });
            vi.spyOn(subject.settings.stateStore, "remove")
                .mockImplementation(async () => item.toStorageString());
            const validateSigninResponseMock = vi.spyOn(subject["_validator"], "validateSigninResponse")
                .mockResolvedValue();
            const metadataServiceMock = vi.spyOn(subject["metadataService"], "getTokenEndpoint").mockResolvedValue("http://sts/token");

            // act
            const response = await subject.processSigninResponse("http://app/cb?state=1");

            // assert
            expect(metadataServiceMock).toHaveBeenCalled();
            expect(validateSigninResponseMock).toHaveBeenCalledWith(response, item, { "DPoP": expect.any(String) });
        });

        it("should retry code request if original fails with ErrorDPoPNonce exception", async () => {
            subject = new OidcClient({
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                post_logout_redirect_uri: "http://app",
                dpop: {
                    bind_authorization_code: false,
                    store: new IndexedDbDPoPStore(),
                },
            });

            // arrange
            const item = await SigninState.create({
                id: "1",
                authority: "authority",
                client_id: "client",
                redirect_uri: "http://app/cb",
                scope: "scope",
                request_type: "type",
            });
            vi.spyOn(subject.settings.stateStore, "remove")
                .mockImplementation(async () => item.toStorageString());
            const validateSigninResponseMock = vi.spyOn(subject["_validator"], "validateSigninResponse")
                .mockRejectedValueOnce(new ErrorDPoPNonce("some-nonce"));
            const getDpopProofMock = vi.spyOn(subject, "getDpopProof");
            const metadataServiceMock = vi.spyOn(subject["metadataService"], "getTokenEndpoint").mockResolvedValue("http://sts/token");
            // act
            await subject.processSigninResponse("http://app/cb?state=1");

            // assert
            expect(metadataServiceMock).toHaveBeenCalled();
            expect(validateSigninResponseMock).toHaveBeenCalledTimes(2);
            expect(getDpopProofMock).toHaveBeenCalledTimes(2);
            expect(getDpopProofMock).toHaveBeenNthCalledWith(2, { "_dbName": "oidc", "_storeName": "dpop" }, "some-nonce");
        });

        it("should not delete state when removeState = false", async () => {
            // arrange
            const item = await SigninState.create({
                id: "1",
                authority: "authority",
                client_id: "client",
                redirect_uri: "http://app/cb",
                scope: "scope",
                request_type: "type",
            });
            const getStateMock = vi.spyOn(subject.settings.stateStore, "get")
                .mockImplementation(async () => item.toStorageString());
            const removeStateMock = vi.spyOn(subject.settings.stateStore, "remove")
                .mockImplementation(async () => item.toStorageString());
            vi.spyOn(subject["_validator"], "validateSigninResponse").mockResolvedValue();

            // act
            await subject.processSigninResponse("http://app/cb?state=1", undefined, false);

            // assert
            expect(getStateMock).toHaveBeenCalled();
            expect(removeStateMock).not.toHaveBeenCalled();
        });
    });

    describe("processResourceOwnerPasswordCredentials", () => {

        it("should fail on wrong credentials", async () => {
            // arrange
            vi.spyOn(subject["_tokenClient"], "exchangeCredentials").mockRejectedValue(new Error("Wrong credentials"));

            // act
            await expect(subject.processResourceOwnerPasswordCredentials({ username: "u", password: "p", skipUserInfo: false }))
                // assert
                .rejects.toThrow(Error);
        });

        it("should fail on invalid response", async () => {
            // arrange
            vi.spyOn(subject["_tokenClient"], "exchangeCredentials").mockResolvedValue({});
            vi.spyOn(subject["_validator"], "validateCredentialsResponse").mockRejectedValue(new Error("Wrong response"));

            // act
            await expect(subject.processResourceOwnerPasswordCredentials({ username: "u", password: "p", skipUserInfo: false }))
                // assert
                .rejects.toThrow(Error);
        });

        it("should return response on success", async () => {
            // arrange
            vi.spyOn(subject["_tokenClient"], "exchangeCredentials").mockResolvedValue({
                access_token: "access_token",
                id_token: "id_token",
                scope: "openid profile email",
            });
            vi.spyOn(subject["_validator"], "validateCredentialsResponse").mockImplementation(
                async (response: SigninResponse): Promise<void> => {
                    Object.assign(response, { profile: { sub: "subsub" } });
                },
            );

            // act
            const signinResponse: SigninResponse = await subject.processResourceOwnerPasswordCredentials({ username: "u", password: "p", skipUserInfo: false });

            // assert
            expect(signinResponse).toHaveProperty("access_token", "access_token");
            expect(signinResponse).toHaveProperty("id_token", "id_token");
            expect(signinResponse).toHaveProperty("scope", "openid profile email");
            expect(signinResponse).toHaveProperty("profile", { sub: "subsub" });
        });

    });

    describe("useRefreshToken", () => {
        it("should return a SigninResponse", async () => {
            // arrange
            const tokenResponse = {
                access_token: "new_access_token",
                scope: "replacement scope",
            };
            vi.spyOn(subject["_tokenClient"], "exchangeRefreshToken").mockResolvedValue(tokenResponse);
            const state = new RefreshState({
                refresh_token: "refresh_token",
                id_token: "id_token",
                session_state: "session_state",
                scope: "openid",
                profile: {} as UserProfile,
            });

            // act
            const response = await subject.useRefreshToken({ state });

            // assert
            expect(response).toBeInstanceOf(SigninResponse);
            expect(response).toMatchObject(tokenResponse);
        });

        it("should preserve the session_state and scope", async () => {
            // arrange
            const tokenResponse = {
                access_token: "new_access_token",
            };
            const exchangeRefreshTokenMock =
                vi.spyOn(subject["_tokenClient"], "exchangeRefreshToken")
                    .mockResolvedValue(tokenResponse);
            vi.spyOn(JwtUtils, "decode").mockReturnValue({ sub: "sub" });
            const state = new RefreshState({
                refresh_token: "refresh_token",
                id_token: "id_token",
                session_state: "session_state",
                scope: "openid",
                profile: {} as UserProfile,
            });

            // act
            const response = await subject.useRefreshToken({ state, resource: "resource" });

            // assert
            expect(exchangeRefreshTokenMock).toHaveBeenCalledWith( {
                refresh_token: "refresh_token",
                scope: "openid",
                timeoutInSeconds: undefined,
                resource: "resource",
            });
            expect(response).toBeInstanceOf(SigninResponse);
            expect(response).toMatchObject(tokenResponse);
            expect(response).toHaveProperty("session_state", state.session_state);
            expect(response).toHaveProperty("scope", state.scope);
        });

        it("should filter allowable scopes", async () => {
            // arrange
            const settings: OidcClientSettings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                post_logout_redirect_uri: "http://app",
                refreshTokenAllowedScope: "allowed_scope",
            };
            subject = new OidcClient(settings);

            const tokenResponse = {
                access_token: "new_access_token",
            };
            const exchangeRefreshTokenMock =
                vi.spyOn(subject["_tokenClient"], "exchangeRefreshToken")
                    .mockResolvedValue(tokenResponse);
            vi.spyOn(JwtUtils, "decode").mockReturnValue({ sub: "sub" });
            const state = new RefreshState({
                refresh_token: "refresh_token",
                id_token: "id_token",
                session_state: "session_state",
                scope: "unallowed_scope allowed_scope unallowed_scope_2",
                profile: {} as UserProfile,
            });

            // act
            const response = await subject.useRefreshToken({ state });

            // assert
            expect(exchangeRefreshTokenMock).toHaveBeenCalledWith( {
                refresh_token: "refresh_token",
                scope: "allowed_scope",
                timeoutInSeconds: undefined,
            });
            expect(response).toBeInstanceOf(SigninResponse);
            expect(response).toMatchObject(tokenResponse);
            expect(response).toHaveProperty("session_state", state.session_state);
            expect(response).toHaveProperty("scope", "allowed_scope");
        });

        it("should enforce a matching sub claim", async () => {
            // arrange
            const profiles: Record<string, JwtClaims> = {
                id_token: {
                    sub: "current_sub",
                },
                new_id_token: {
                    sub: "new_sub",
                },
            };
            const tokenResponse = {
                access_token: "new_access_token",
                id_token: "new_id_token",
            };
            vi.spyOn(subject["_tokenClient"], "exchangeRefreshToken").mockResolvedValue(tokenResponse);
            vi.spyOn(JwtUtils, "decode").mockImplementation((token) => profiles[token]);
            const state = new RefreshState({
                refresh_token: "refresh_token",
                id_token: "id_token",
                session_state: "session_state",
                scope: "openid",
                profile: {} as UserProfile,
            });

            // act
            await expect(subject.useRefreshToken({ state }))
                // assert
                .rejects.toThrow("sub in id_token does not match current sub");
        });

        it("should pass DPoP extraHeader to tokenClient.exchangeRefreshToken if DPoP enabled", async () => {
            // arrange
            const settings: OidcClientSettings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                post_logout_redirect_uri: "http://app",
                dpop: {
                    bind_authorization_code: false,
                    store: new IndexedDbDPoPStore(),
                },
            };

            subject = new OidcClient(settings);

            const tokenResponse = {
                access_token: "new_access_token",
            };
            const exchangeRefreshTokenMock =
                vi.spyOn(subject["_tokenClient"], "exchangeRefreshToken")
                    .mockResolvedValue(tokenResponse);
            vi.spyOn(JwtUtils, "decode").mockReturnValue({ sub: "sub" });
            const mockMetaDataService = vi.spyOn(subject["metadataService"], "getTokenEndpoint").mockResolvedValue("http://sts/token");

            const state = new RefreshState({
                refresh_token: "refresh_token",
                id_token: "id_token",
                session_state: "session_state",
                scope: "openid",
                profile: {} as UserProfile,
            });

            // act
            const response = await subject.useRefreshToken({ state, resource: "resource" });

            // assert
            expect(mockMetaDataService).toHaveBeenCalled();
            expect(exchangeRefreshTokenMock).toHaveBeenCalledWith( {
                refresh_token: "refresh_token",
                scope: "openid",
                timeoutInSeconds: undefined,
                resource: "resource",
                extraHeaders: { "DPoP": expect.any(String) },
            });
            expect(response).toBeInstanceOf(SigninResponse);
            expect(response).toMatchObject(tokenResponse);
            expect(response).toHaveProperty("session_state", state.session_state);
            expect(response).toHaveProperty("scope", state.scope);
        });

        it("should retry token exchange if tokenClient exchange throws ErrorDPoPNonce exception", async () => {
            // arrange
            const settings: OidcClientSettings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                post_logout_redirect_uri: "http://app",
                dpop: {
                    bind_authorization_code: false,
                    store: new IndexedDbDPoPStore(),
                },
            };

            subject = new OidcClient(settings);

            const tokenResponse = {
                access_token: "new_access_token",
            };
            const exchangeRefreshTokenMock =
                vi.spyOn(subject["_tokenClient"], "exchangeRefreshToken")
                    .mockRejectedValueOnce(new ErrorDPoPNonce("some-nonce"))
                    .mockResolvedValueOnce(tokenResponse);
            vi.spyOn(JwtUtils, "decode").mockReturnValue({ sub: "sub" });
            vi.spyOn(subject["metadataService"], "getTokenEndpoint").mockResolvedValue("http://sts/token");
            const getDpopProofSpy = vi.spyOn(subject, "getDpopProof");

            const state = new RefreshState({
                refresh_token: "refresh_token",
                id_token: "id_token",
                session_state: "session_state",
                scope: "openid",
                profile: {} as UserProfile,
            });

            // act
            await subject.useRefreshToken({ state, resource: "resource" });

            // assert

            expect(exchangeRefreshTokenMock).toHaveBeenCalledTimes(2);
            expect(getDpopProofSpy).toHaveBeenCalledTimes(2);
            expect(getDpopProofSpy).toHaveBeenNthCalledWith(2, { "_dbName": "oidc", "_storeName": "dpop" }, "some-nonce");
        });

        it("should pass extraHeaders to tokenClient.exchangeRefreshToken if supplied", async () => {
            // arrange
            const tokenResponse = {
                access_token: "new_access_token",
            };
            const exchangeRefreshTokenMock =
                vi.spyOn(subject["_tokenClient"], "exchangeRefreshToken")
                    .mockResolvedValue(tokenResponse);
            vi.spyOn(JwtUtils, "decode").mockReturnValue({ sub: "sub" });
            const state = new RefreshState({
                refresh_token: "refresh_token",
                id_token: "id_token",
                session_state: "session_state",
                scope: "openid",
                profile: {} as UserProfile,
            });
            const extraHeaders: Record<string, ExtraHeader> = { "foo": "bar" };

            // act
            const response = await subject.useRefreshToken({ state, resource: "resource", extraHeaders: extraHeaders });

            // assert
            expect(exchangeRefreshTokenMock).toHaveBeenCalledWith( {
                refresh_token: "refresh_token",
                scope: "openid",
                timeoutInSeconds: undefined,
                resource: "resource",
                extraHeaders: extraHeaders,
            });
            expect(response).toBeInstanceOf(SigninResponse);
            expect(response).toMatchObject(tokenResponse);
            expect(response).toHaveProperty("session_state", state.session_state);
            expect(response).toHaveProperty("scope", state.scope);
        });
    });

    describe("createSignoutRequest", () => {
        it("should return SignoutRequest", async () => {
            // arrange
            vi.spyOn(subject.metadataService, "getEndSessionEndpoint").mockImplementation(() => Promise.resolve("http://sts/signout"));

            // act
            const request = await subject.createSignoutRequest();

            // assert
            expect(request).toBeInstanceOf(SignoutRequest);
        });

        it("should pass state in place of data to SignoutRequest", async () => {
            // arrange
            vi.spyOn(subject.metadataService, "getEndSessionEndpoint").mockImplementation(() => Promise.resolve("http://sts/signout"));

            // act
            const request = await subject.createSignoutRequest({
                state: "foo",
                post_logout_redirect_uri: "bar",
                id_token_hint: "baz",
            });

            // assert
            expect(request.state).toBeDefined();
            expect(request.state?.data).toEqual("foo");
            const url = request.url;
            expect(url).toContain("http://sts/signout");
            expect(url).toContain("post_logout_redirect_uri=bar");
            expect(url).toContain("id_token_hint=baz");
        });

        it("should pass params to SignoutRequest", async () => {
            // arrange
            vi.spyOn(subject.metadataService, "getEndSessionEndpoint").mockImplementation(() => Promise.resolve("http://sts/signout"));

            // act
            const request = await subject.createSignoutRequest({
                state: "foo",
                post_logout_redirect_uri: "bar",
                id_token_hint: "baz",
                url_state: "qux",
            });

            // assert
            expect(request.state).toBeDefined();
            expect(request.state?.data).toEqual("foo");
            const url = request.url;
            expect(url).toContain("http://sts/signout");
            expect(url).toContain("post_logout_redirect_uri=bar");
            expect(url).toContain("id_token_hint=baz");
            expect(url).toContain(encodeURIComponent(URL_STATE_DELIMITER + "qux"));
        });

        it("should pass params to SignoutRequest w/o id_token_hint and client_id", async () => {
            // arrange
            vi.spyOn(subject.metadataService, "getEndSessionEndpoint").mockImplementation(() => Promise.resolve("http://sts/signout"));

            // act
            const request = await subject.createSignoutRequest({
                state: "foo",
                post_logout_redirect_uri: "bar",
            });

            // assert
            expect(request.state).toBeDefined();
            expect(request.state?.data).toEqual("foo");
            const url = request.url;
            expect(url).toContain("http://sts/signout");
            expect(url).toContain("post_logout_redirect_uri=bar");
            expect(url).toContain("client_id=client");
        });

        it("should pass params to SignoutRequest with client_id", async () => {
            // arrange
            vi.spyOn(subject.metadataService, "getEndSessionEndpoint").mockImplementation(() => Promise.resolve("http://sts/signout"));

            // act
            const request = await subject.createSignoutRequest({
                state: "foo",
                post_logout_redirect_uri: "bar",
                client_id: "baz",
            });

            // assert
            expect(request.state).toBeDefined();
            expect(request.state?.data).toEqual("foo");
            const url = request.url;
            expect(url).toContain("http://sts/signout");
            expect(url).toContain("post_logout_redirect_uri=bar");
            expect(url).toContain("client_id=baz");
        });

        it("should fail if metadata fails", async () => {
            // arrange
            vi.spyOn(subject.metadataService, "getEndSessionEndpoint").mockRejectedValue(new Error("test"));

            // act
            try {
                await subject.createSignoutRequest();
                fail("should not come here");
            }
            catch (err) {
                expect(err).toBeInstanceOf(Error);
                expect((err as Error).message).toContain("test");
            }
        });

        it("should fail if no signout endpoint on metadata", async () => {
            // arrange
            vi.spyOn(subject.metadataService, "getEndSessionEndpoint").mockImplementation(() => Promise.resolve(undefined));

            // act
            try {
                await subject.createSignoutRequest();
                fail("should not come here");
            }
            catch (err) {
                expect(err).toBeInstanceOf(Error);
                expect((err as Error).message).toContain("No end session endpoint");
            }
        });

        it("should store state", async () => {
            // arrange
            vi.spyOn(subject.metadataService, "getEndSessionEndpoint").mockImplementation(() => Promise.resolve("http://sts/signout"));
            const setMock = vi.spyOn(subject.settings.stateStore, "set").mockImplementation(() => Promise.resolve());

            // act
            await subject.createSignoutRequest({
                state: "foo",
            });

            // assert
            expect(setMock).toHaveBeenCalled();
        });

        it("should not generate state if no data", async () => {
            // arrange
            vi.spyOn(subject.metadataService, "getEndSessionEndpoint").mockImplementation(() => Promise.resolve("http://sts/signout"));
            const setMock = vi.spyOn(subject.settings.stateStore, "set").mockImplementation(() => Promise.resolve());

            // act
            await subject.createSignoutRequest();

            // assert
            expect(setMock).not.toHaveBeenCalled();
        });
    });

    describe("readSignoutResponseState", () => {
        it("should return a promise", async () => {
            // act
            const p = subject.readSignoutResponseState("http://app/cb?state=state");

            // assert
            expect(p).toBeInstanceOf(Promise);
            // eslint-disable-next-line no-empty
            try { await p; } catch {}
        });

        it("should return result if no state on response", async () => {
            // act
            const { response } = await subject.readSignoutResponseState("http://app/cb");

            // assert
            expect(response).toBeInstanceOf(SignoutResponse);
        });

        it("should return error", async () => {
            // act
            try {
                await subject.readSignoutResponseState("http://app/cb?error=foo");
                fail("should not come here");
            }
            catch (err) {
                expect(err).toBeInstanceOf(Error);
                expect((err as ErrorResponse).error).toEqual("foo");
            }
        });

        it("should fail if storage fails", async () => {
            // arrange
            vi.spyOn(subject.settings.stateStore, "get").mockRejectedValue(new Error("fail"));

            // act
            try {
                await subject.readSignoutResponseState("http://app/cb?state=state");
                fail("should not come here");
            }
            catch (err) {
                expect(err).toBeInstanceOf(Error);
                expect((err as Error).message).toContain("fail");
            }
        });

        it("should deserialize stored state and return state and response", async () => {
            // arrange
            const item = new State({ id: "1", request_type: "type" }).toStorageString();
            vi.spyOn(subject.settings.stateStore, "get").mockImplementation(() => Promise.resolve(item));

            // act
            const { state, response } = await subject.readSignoutResponseState("http://app/cb?state=1");

            // assert
            expect(state).toBeDefined();
            expect(state?.id).toEqual("1");
            expect(state?.request_type).toEqual("type");
            expect(response.state).toEqual("1");
        });

        it("should call validator with state even if error in response", async () => {
            // arrange
            const item = new State({
                id: "1",
                data: "bar",
                request_type: "type",
            });
            vi.spyOn(subject.settings.stateStore, "remove")
                .mockImplementation(() => Promise.resolve(item.toStorageString()));
            const validateSignoutResponse = vi.spyOn(subject["_validator"], "validateSignoutResponse")
                .mockReturnValue();

            // act
            const response = await subject.processSignoutResponse("http://app/cb?state=1&error=foo");

            // assert
            expect(validateSignoutResponse).toHaveBeenCalledWith(response, item);
        });
    });

    describe("processSignoutResponse", () => {
        it("should return a promise", async () => {
            // act
            const p = subject.processSignoutResponse("state=state");

            // assert
            expect(p).toBeInstanceOf(Promise);
            // eslint-disable-next-line no-empty
            try { await p; } catch {}
        });

        it("should return result if no state on response", async () => {
            // act
            const response = await subject.processSignoutResponse("http://app/cb");

            // assert
            expect(response).toBeInstanceOf(SignoutResponse);
        });

        it("should return error", async () => {
            // act
            try {
                await subject.processSignoutResponse("http://app/cb?error=foo");
                fail("should not come here");
            }
            catch (err) {
                expect(err).toBeInstanceOf(Error);
                expect((err as ErrorResponse).error).toEqual("foo");
            }
        });

        it("should fail if storage fails", async () => {
            // arrange
            vi.spyOn(subject.settings.stateStore, "remove").mockRejectedValue(new Error("fail"));

            // act
            try {
                await subject.processSignoutResponse("http://app/cb?state=state");
                fail("should not come here");
            }
            catch (err) {
                expect(err).toBeInstanceOf(Error);
                expect((err as Error).message).toContain("fail");
            }
        });

        it("should deserialize stored state and call validator", async () => {
            // arrange
            const item = new State({
                id: "1",
                request_type: "type",
            });
            vi.spyOn(subject.settings.stateStore, "remove")
                .mockImplementation(async () => item.toStorageString());
            const validateSignoutResponse = vi.spyOn(subject["_validator"], "validateSignoutResponse")
                .mockReturnValue();

            // act
            const response = await subject.processSignoutResponse("http://app/cb?state=1");

            // assert
            expect(validateSignoutResponse).toHaveBeenCalledWith(response, item);
        });

        it("should call validator with state even if error in response", async () => {
            // arrange
            const item = new State({
                id: "1",
                data: "bar",
                request_type: "type",
            });
            vi.spyOn(subject.settings.stateStore, "remove")
                .mockImplementation(async () => item.toStorageString());
            const validateSignoutResponse = vi.spyOn(subject["_validator"], "validateSignoutResponse")
                .mockReturnValue();

            // act
            const response = await subject.processSignoutResponse("http://app/cb?state=1&error=foo");

            // assert
            expect(validateSignoutResponse).toHaveBeenCalledWith(response, item);
        });
    });

    describe("clearStaleState", () => {

        it("should call State.clearStaleState", async () => {
            // arrange
            const clearStaleState = vi.spyOn(State, "clearStaleState");

            // act
            await subject.clearStaleState();

            // assert
            expect(clearStaleState).toHaveBeenCalled();
        });
    });

    describe("revokeToken", () => {
        it("revokes a token type", async () => {
            // arrange
            const revokeSpy = vi.spyOn(subject["_tokenClient"], "revoke").mockResolvedValue();

            // act
            await subject.revokeToken("token", "access_token");

            // assert
            expect(revokeSpy).toHaveBeenCalledWith({
                token: "token",
                token_type_hint: "access_token",
            });
        });
    });

    describe("getDpopProof", () => {
        it("stores a nonce if one is provided", async () => {
            // arrange
            const store = new IndexedDbDPoPStore();
            const keyPair = await CryptoUtils.generateDPoPKeys();
            vi.spyOn(CryptoUtils, "generateDPoPKeys").mockResolvedValue(keyPair);

            const settings: OidcClientSettings = {
                authority: "authority",
                client_id: "dpop_client",
                redirect_uri: "redirect",
                post_logout_redirect_uri: "http://app",
                dpop: {
                    bind_authorization_code: false,
                    store: store,
                },
            };

            subject = new OidcClient(settings);

            vi.spyOn(subject["metadataService"], "getTokenEndpoint").mockResolvedValue("http://sts/token");

            // act
            await subject.getDpopProof(store, "some-nonce");
            const storedDPoPState = await subject.settings.dpop?.store.get("dpop_client");
            // assert

            expect(storedDPoPState?.nonce).toEqual("some-nonce");
        });

        it("updates the stored nonce if a new one is provided", async () => {
            // arrange
            const store = new IndexedDbDPoPStore();
            const keyPair = await CryptoUtils.generateDPoPKeys();
            vi.spyOn(CryptoUtils, "generateDPoPKeys").mockResolvedValue(keyPair);
            const dpopState = new DPoPState(keyPair, "some-nonce");

            const settings: OidcClientSettings = {
                authority: "authority",
                client_id: "dpop_client",
                redirect_uri: "redirect",
                post_logout_redirect_uri: "http://app",
                dpop: {
                    bind_authorization_code: false,
                    store: store,
                },
            };

            subject = new OidcClient(settings);

            vi.spyOn(subject["metadataService"], "getTokenEndpoint").mockResolvedValue("http://sts/token");
            await subject.getDpopProof(store, "some-nonce");
            let storedDPoPState = await subject.settings.dpop?.store.get("dpop_client");
            expect(storedDPoPState?.nonce).toEqual("some-nonce");
            dpopState.nonce = "some-other-nonce";

            // act
            await subject.getDpopProof(store, "some-other-nonce");
            storedDPoPState = await subject.settings.dpop?.store.get("dpop_client");

            // assert
            expect(storedDPoPState?.nonce).toEqual("some-other-nonce");
        });
    });
});
