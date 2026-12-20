import { CryptoUtils } from "./utils";
import { TokenClient } from "./TokenClient";
import { MetadataService } from "./MetadataService";
import { type ExtraHeader, type OidcClientSettings, OidcClientSettingsStore } from "./OidcClientSettings";
import { describe, beforeEach, it, expect, vi } from "vitest";

describe("TokenClient", () => {
    let settings: OidcClientSettings;
    let metadataService: MetadataService;
    let subject: TokenClient;

    beforeEach(() => {
        settings = {
            authority: "authority",
            client_id: "client_id",
            redirect_uri: "redirect_uri",
        };
        const settingsStore = new OidcClientSettingsStore(settings);
        metadataService = new MetadataService(settingsStore);

        subject = new TokenClient(settingsStore, metadataService);
    });

    describe("exchangeCode", () => {
        it("should have client_id", async () => {
            // arrange
            settings.client_id = "";
            subject = new TokenClient(new OidcClientSettingsStore(settings), metadataService);

            // act
            await expect(subject.exchangeCode({ code: "code", code_verifier: "code_verifier" }))
                // assert
                .rejects.toThrow(Error);
        });

        it("should have redirect_uri", async () => {
            // arrange
            settings.redirect_uri = "";
            subject = new TokenClient(new OidcClientSettingsStore(settings), metadataService);

            // act
            await expect(subject.exchangeCode({ code: "code", code_verifier: "code_verifier" }))
                // assert
                .rejects.toThrow(Error);
        });

        it("should have code", async () => {
            // act
            await expect(subject.exchangeCode({ code: "", code_verifier: "code_verifier" }))
                // assert
                .rejects.toThrow(Error);
        });

        it("should have code_verifier", async () => {
            // act
            await expect(subject.exchangeCode({ code: "code", code_verifier: "" }))
                // assert
                .rejects.toThrow(Error);
        });

        it("should have client_secret when using client_secret_basic", async () => {
            // arrange
            delete settings.client_secret;
            settings.client_authentication = "client_secret_basic";
            subject = new TokenClient(new OidcClientSettingsStore(settings), metadataService);

            // act
            await expect(subject.exchangeCode({ code: "code", code_verifier: "code_verifier" }))
                // assert
                .rejects.toThrow(Error);
        });

        it("should calculate basic auth when using client_secret_basic", async () => {
            // arrange
            settings.client_authentication = "client_secret_basic";
            settings.client_secret = "client_secret";
            subject = new TokenClient(new OidcClientSettingsStore(settings), metadataService);
            const getTokenEndpointMock = vi.spyOn(subject["_metadataService"], "getTokenEndpoint")
                .mockResolvedValue("http://sts/token_endpoint");
            const postFormMock = vi.spyOn(subject["_jsonService"], "postForm")
                .mockResolvedValue({});
            const generateBasicAuthSpy = vi.spyOn(CryptoUtils, "generateBasicAuth");

            // act
            await subject.exchangeCode({ code: "code", code_verifier: "code_verifier" });

            // assert
            expect(generateBasicAuthSpy).toHaveBeenCalledWith("client_id", "client_secret");
            expect(getTokenEndpointMock).toHaveBeenCalledWith(false);
            expect(postFormMock).toHaveBeenCalledWith(
                "http://sts/token_endpoint",
                expect.objectContaining({
                    body: expect.any(URLSearchParams),
                    basicAuth: expect.stringContaining(""),
                }),
            );
        });

        it("should include client secret when using client_secret_post", async () => {
            // arrange
            settings.client_authentication = "client_secret_post";
            settings.client_secret = "client_secret";
            subject = new TokenClient(new OidcClientSettingsStore(settings), metadataService);
            const getTokenEndpointMock = vi.spyOn(subject["_metadataService"], "getTokenEndpoint")
                .mockResolvedValue("http://sts/token_endpoint");
            const postFormMock = vi.spyOn(subject["_jsonService"], "postForm")
                .mockResolvedValue({});

            // act
            await subject.exchangeCode({ code: "code", code_verifier: "code_verifier" });

            // assert
            expect(getTokenEndpointMock).toHaveBeenCalledWith(false);
            expect(postFormMock).toHaveBeenCalledWith(
                "http://sts/token_endpoint",
                expect.objectContaining({
                    body: expect.any(URLSearchParams),
                    basicAuth: undefined,
                }),
            );
            const opts = postFormMock.mock.calls[0][1];
            const params = Object.fromEntries(opts.body);
            expect(params).toHaveProperty("client_secret", "client_secret");
        });

        it("should call postForm", async () => {
            // arrange
            const getTokenEndpointMock = vi.spyOn(subject["_metadataService"], "getTokenEndpoint")
                .mockResolvedValue("http://sts/token_endpoint");
            const postFormMock = vi.spyOn(subject["_jsonService"], "postForm")
                .mockResolvedValue({});

            // act
            await subject.exchangeCode({ code: "code", code_verifier: "code_verifier" });

            // assert
            expect(getTokenEndpointMock).toHaveBeenCalledWith(false);
            expect(postFormMock).toHaveBeenCalledWith(
                "http://sts/token_endpoint",
                expect.objectContaining({
                    body: expect.any(URLSearchParams),
                    basicAuth: undefined,
                }),
            );
        });

        it("should call postForm with extraHeaders if extraHeaders are supplied", async () => {
            // arrange
            const getTokenEndpointMock = vi.spyOn(subject["_metadataService"], "getTokenEndpoint")
                .mockResolvedValue("http://sts/token_endpoint");
            const postFormMock = vi.spyOn(subject["_jsonService"], "postForm")
                .mockResolvedValue({});
            const extraHeaders: Record<string, ExtraHeader> = { "foo": "bar" };
            // act
            await subject.exchangeCode({ code: "code", code_verifier: "code_verifier", extraHeaders: extraHeaders });

            // assert
            expect(getTokenEndpointMock).toHaveBeenCalledWith(false);
            expect(postFormMock).toHaveBeenCalledWith(
                "http://sts/token_endpoint",
                expect.objectContaining({
                    body: expect.any(URLSearchParams),
                    basicAuth: undefined,
                    extraHeaders: extraHeaders,
                }),
            );
        });
    });

    describe("exchangeCredentials", () => {

        it("should have client_id", async () => {
            // arrange
            settings.client_id = "";
            subject = new TokenClient(new OidcClientSettingsStore(settings), metadataService);

            // act
            await expect(subject.exchangeCredentials({ username: "u", password: "p" }))
                // assert
                .rejects.toThrow(Error);
        });

        it("should have client_secret when using client_secret_basic", async () => {
            // arrange
            delete settings.client_secret;
            settings.client_authentication = "client_secret_basic";
            subject = new TokenClient(new OidcClientSettingsStore(settings), metadataService);

            // act
            await expect(subject.exchangeCredentials({ username: "u", password: "p" }))
                // assert
                .rejects.toThrow(Error);
        });

        it("should calculate basic auth when using client_secret_basic", async () => {
            // arrange
            settings.client_authentication = "client_secret_basic";
            settings.client_secret = "client_secret";
            subject = new TokenClient(new OidcClientSettingsStore(settings), metadataService);
            const getTokenEndpointMock = vi.spyOn(subject["_metadataService"], "getTokenEndpoint")
                .mockResolvedValue("http://sts/token_endpoint");
            const postFormMock = vi.spyOn(subject["_jsonService"], "postForm")
                .mockResolvedValue({});
            const generateBasicAuthSpy = vi.spyOn(CryptoUtils, "generateBasicAuth");

            // act
            await subject.exchangeCredentials({ username: "u", password: "p" });

            // assert
            expect(generateBasicAuthSpy).toHaveBeenCalledWith("client_id", "client_secret");
            expect(getTokenEndpointMock).toHaveBeenCalledWith(false);
            expect(postFormMock).toHaveBeenCalledWith(
                "http://sts/token_endpoint",
                expect.objectContaining({
                    body: expect.any(URLSearchParams),
                    basicAuth: expect.stringContaining("Y2xpZW50X2lkOmNsaWVudF9zZWNyZXQ="),
                }),
            );
        });

        it("should include client secret when using client_secret_post", async () => {
            // arrange
            settings.client_authentication = "client_secret_post";
            settings.client_secret = "client_secret";
            subject = new TokenClient(new OidcClientSettingsStore(settings), metadataService);
            const getTokenEndpointMock = vi.spyOn(subject["_metadataService"], "getTokenEndpoint")
                .mockResolvedValue("http://sts/token_endpoint");
            const postFormMock = vi.spyOn(subject["_jsonService"], "postForm")
                .mockResolvedValue({});

            // act
            await subject.exchangeCredentials({ username: "u", password: "p" });

            // assert
            expect(getTokenEndpointMock).toHaveBeenCalledWith(false);
            expect(postFormMock).toHaveBeenCalledWith(
                "http://sts/token_endpoint",
                expect.objectContaining({
                    body: expect.any(URLSearchParams),
                    basicAuth: undefined,
                }),
            );
            const opts = postFormMock.mock.calls[0][1];
            const params = Object.fromEntries(opts.body);
            expect(params).toHaveProperty("client_secret", "client_secret");
        });

        it("should call postForm", async () => {
            // arrange
            const getTokenEndpointMock = vi.spyOn(subject["_metadataService"], "getTokenEndpoint")
                .mockResolvedValue("http://sts/token_endpoint");
            const postFormMock = vi.spyOn(subject["_jsonService"], "postForm")
                .mockResolvedValue({});

            // act
            await subject.exchangeCredentials({ username: "u", password: "p" });

            // assert
            expect(getTokenEndpointMock).toHaveBeenCalledWith(false);
            expect(postFormMock).toHaveBeenCalledWith(
                "http://sts/token_endpoint",
                expect.objectContaining({
                    body: expect.any(URLSearchParams),
                    basicAuth: undefined,
                }),
            );
        });
    });

    describe("exchangeRefreshToken", () => {
        it("should have client_id", async () => {
            // arrange
            settings.client_id = "";
            subject = new TokenClient(new OidcClientSettingsStore(settings), metadataService);

            // act
            await expect(subject.exchangeRefreshToken({ refresh_token: "refresh_token" }))
                // assert
                .rejects.toThrow(Error);
        });

        it("should have redirect_uri", async () => {
            // arrange
            settings.redirect_uri = "";
            subject = new TokenClient(new OidcClientSettingsStore(settings), metadataService);

            // act
            await expect(subject.exchangeRefreshToken({ refresh_token: "refresh_token" }))
                // assert
                .rejects.toThrow(Error);
        });

        it("should have refresh_token", async () => {
            // act
            await expect(subject.exchangeRefreshToken({ refresh_token: "" }))
                // assert
                .rejects.toThrow(Error);
        });

        it("should have client_secret when using client_secret_basic", async () => {
            // arrange
            delete settings.client_secret;
            settings.client_authentication = "client_secret_basic";
            subject = new TokenClient(new OidcClientSettingsStore(settings), metadataService);

            // act
            await expect(subject.exchangeRefreshToken({ refresh_token: "refresh_token" }))
                // assert
                .rejects.toThrow("A client_secret is required");
        });

        it("should calculate basic auth when using client_secret_basic", async () => {
            // arrange
            settings.client_authentication = "client_secret_basic";
            settings.client_secret = "client_secret";
            subject = new TokenClient(new OidcClientSettingsStore(settings), metadataService);
            const getTokenEndpointMock = vi.spyOn(subject["_metadataService"], "getTokenEndpoint")
                .mockResolvedValue("http://sts/token_endpoint");
            const postFormMock = vi.spyOn(subject["_jsonService"], "postForm")
                .mockResolvedValue({});

            // act
            await subject.exchangeRefreshToken({ refresh_token: "refresh_token" });

            // assert
            expect(getTokenEndpointMock).toHaveBeenCalledWith(false);
            expect(postFormMock).toHaveBeenCalledWith(
                "http://sts/token_endpoint",
                expect.objectContaining({
                    body: expect.any(URLSearchParams),
                    basicAuth: expect.stringContaining(""),
                    timeoutInSeconds: undefined,
                }),
            );
        });

        it("should include client secret when using client_secret_post", async () => {
            // arrange
            settings.client_authentication = "client_secret_post";
            settings.client_secret = "client_secret";
            subject = new TokenClient(new OidcClientSettingsStore(settings), metadataService);
            const getTokenEndpointMock = vi.spyOn(subject["_metadataService"], "getTokenEndpoint")
                .mockResolvedValue("http://sts/token_endpoint");
            const postFormMock = vi.spyOn(subject["_jsonService"], "postForm")
                .mockResolvedValue({});

            // act
            await subject.exchangeRefreshToken({ refresh_token: "refresh_token" });

            // assert
            expect(getTokenEndpointMock).toHaveBeenCalledWith(false);
            expect(postFormMock).toHaveBeenCalledWith(
                "http://sts/token_endpoint",
                expect.objectContaining({
                    body: expect.any(URLSearchParams),
                    basicAuth: undefined,
                    timeoutInSeconds: undefined,
                }),
            );
            const opts = postFormMock.mock.calls[0][1];
            const params = Object.fromEntries(opts.body);
            expect(params).toHaveProperty("client_secret", "client_secret");
        });

        it("should not include scope if omitScopeWhenRequesting is true", async () => {
            settings.omitScopeWhenRequesting = true;
            subject = new TokenClient(new OidcClientSettingsStore(settings), metadataService);
            const getTokenEndpointMock = vi.spyOn(subject["_metadataService"], "getTokenEndpoint")
                .mockResolvedValue("http://sts/token_endpoint");
            const postFormMock = vi.spyOn(subject["_jsonService"], "postForm")
                .mockResolvedValue({});

            // act
            await subject.exchangeRefreshToken({ refresh_token: "refresh_token" });

            // assert
            expect(getTokenEndpointMock).toHaveBeenCalledWith(false);
            expect(postFormMock).toHaveBeenCalledWith(
                "http://sts/token_endpoint",
                expect.objectContaining({
                    body: expect.any(URLSearchParams),
                    basicAuth: undefined,
                    timeoutInSeconds: undefined,
                }),
            );
            const opts = postFormMock.mock.calls[0][1];
            const params = Object.fromEntries(opts.body);
            expect(params).not.toHaveProperty("scope");
        });

        it("should call postForm", async () => {
            // arrange
            const getTokenEndpointMock = vi.spyOn(subject["_metadataService"], "getTokenEndpoint")
                .mockResolvedValue("http://sts/token_endpoint");
            const postFormMock = vi.spyOn(subject["_jsonService"], "postForm")
                .mockResolvedValue({});

            // act
            await subject.exchangeRefreshToken({ refresh_token: "refresh_token" });

            // assert
            expect(getTokenEndpointMock).toHaveBeenCalledWith(false);
            expect(postFormMock).toHaveBeenCalledWith(
                "http://sts/token_endpoint",
                expect.objectContaining({
                    body: expect.any(URLSearchParams),
                    basicAuth: undefined,
                    timeoutInSeconds: undefined,
                }),
            );
        });

        it("should call postForm with extraHeaders if extraHeaders are supplied", async () => {
            // arrange
            const getTokenEndpointMock = vi.spyOn(subject["_metadataService"], "getTokenEndpoint")
                .mockResolvedValue("http://sts/token_endpoint");
            const postFormMock = vi.spyOn(subject["_jsonService"], "postForm")
                .mockResolvedValue({});
            const extraHeaders: Record<string, ExtraHeader> = { "foo": "bar" };
            // act
            await subject.exchangeRefreshToken({ refresh_token: "refresh_token", extraHeaders: extraHeaders });

            // assert
            expect(getTokenEndpointMock).toHaveBeenCalledWith(false);
            expect(postFormMock).toHaveBeenCalledWith(
                "http://sts/token_endpoint",
                expect.objectContaining({
                    body: expect.any(URLSearchParams),
                    basicAuth: undefined,
                    timeoutInSeconds: undefined,
                    extraHeaders: extraHeaders,
                }),
            );
        });
    });

    describe("revoke", () => {
        it("should have token", async () => {
            // act
            await expect(subject.revoke({ token: "", token_type_hint: "access_token" }))
                // assert
                .rejects.toThrow(Error);
        });

        it("should call postForm", async () => {
            // arrange
            settings.client_secret = "client_secret";
            subject = new TokenClient(new OidcClientSettingsStore(settings), metadataService);

            const getTokenEndpointMock = vi.spyOn(subject["_metadataService"], "getRevocationEndpoint")
                .mockResolvedValue("http://sts/revoke_endpoint");
            const postFormMock = vi.spyOn(subject["_jsonService"], "postForm")
                .mockResolvedValue({});

            // act
            await subject.revoke({ token: "token", token_type_hint: "access_token" });

            // assert
            expect(getTokenEndpointMock).toHaveBeenCalledWith(false);
            expect(postFormMock).toHaveBeenCalledWith(
                "http://sts/revoke_endpoint",
                expect.objectContaining({
                    body: expect.any(URLSearchParams),
                }),
            );
        });
    });

    describe("pushAuthorizationRequest", () => {
        it("should send public client PAR POST with client_id and all params without Authorization header", async () => {
            // arrange
            vi.spyOn(subject["_metadataService"], "getPushedAuthorizationRequestEndpoint")
                .mockResolvedValue("http://sts/par");
            const postFormMock = vi.spyOn(subject["_jsonService"], "postForm")
                .mockResolvedValue({
                    request_uri: "opaque-request-handle-123",
                    expires_in: 90,
                });

            const inputParams = new URLSearchParams({
                client_id: "client_id",
                redirect_uri: "http://app/cb",
                response_type: "code",
                scope: "openid profile",
                state: "state-1",
                code_challenge: "challenge-1",
                code_challenge_method: "S256",
            });

            // act
            const result = await subject.pushAuthorizationRequest(inputParams);

            // assert
            expect(result).toEqual({
                request_uri: "opaque-request-handle-123",
                expires_in: 90,
            });
            expect(postFormMock).toHaveBeenCalledWith(
                "http://sts/par",
                expect.objectContaining({
                    body: expect.any(URLSearchParams),
                    basicAuth: undefined,
                }),
            );
            const sentBody = postFormMock.mock.calls[0][1].body;
            expect(sentBody.getAll("client_id")).toEqual(["client_id"]);
            expect(sentBody.has("client_secret")).toBe(false);
            expect(sentBody.get("code_challenge")).toBe("challenge-1");
            expect(sentBody.get("state")).toBe("state-1");
        });

        it("should send single client_id and client_secret in body when using client_secret_post", async () => {
            // arrange
            settings.client_authentication = "client_secret_post";
            settings.client_secret = "client_secret";
            subject = new TokenClient(new OidcClientSettingsStore(settings), metadataService);
            vi.spyOn(subject["_metadataService"], "getPushedAuthorizationRequestEndpoint")
                .mockResolvedValue("http://sts/par");
            const postFormMock = vi.spyOn(subject["_jsonService"], "postForm")
                .mockResolvedValue({
                    request_uri: "urn:ietf:params:oauth:request_uri:abc",
                    expires_in: 60,
                });

            const inputParams = new URLSearchParams({
                client_id: "client_id",
                response_type: "code",
            });

            // act
            await subject.pushAuthorizationRequest(inputParams);

            // assert
            const sentOpts = postFormMock.mock.calls[0][1];
            expect(sentOpts.basicAuth).toBeUndefined();
            expect(sentOpts.body.getAll("client_id")).toEqual(["client_id"]);
            expect(sentOpts.body.getAll("client_secret")).toEqual(["client_secret"]);
            // Caller params are not mutated with client_secret
            expect(inputParams.has("client_secret")).toBe(false);
        });

        it("should send Basic Authorization header AND keep client_id in body while omitting client_secret from body for client_secret_basic", async () => {
            // arrange
            settings.client_authentication = "client_secret_basic";
            settings.client_secret = "client_secret";
            subject = new TokenClient(new OidcClientSettingsStore(settings), metadataService);
            vi.spyOn(subject["_metadataService"], "getPushedAuthorizationRequestEndpoint")
                .mockResolvedValue("http://sts/par");
            const postFormMock = vi.spyOn(subject["_jsonService"], "postForm")
                .mockResolvedValue({
                    request_uri: "urn:ietf:params:oauth:request_uri:basic",
                    expires_in: 60,
                });
            const generateBasicAuthSpy = vi.spyOn(CryptoUtils, "generateBasicAuth");

            const inputParams = new URLSearchParams({
                client_id: "client_id",
                redirect_uri: "http://app/cb",
                response_type: "code",
            });

            // act
            await subject.pushAuthorizationRequest(inputParams);

            // assert
            expect(generateBasicAuthSpy).toHaveBeenCalledWith("client_id", "client_secret");
            const sentOpts = postFormMock.mock.calls[0][1];
            expect(sentOpts.basicAuth).toBe("Y2xpZW50X2lkOmNsaWVudF9zZWNyZXQ=");
            expect(sentOpts.body.getAll("client_id")).toEqual(["client_id"]);
            expect(sentOpts.body.has("client_secret")).toBe(false);
        });

        it("should preserve repeated multi-value resource keys in form body", async () => {
            // arrange
            vi.spyOn(subject["_metadataService"], "getPushedAuthorizationRequestEndpoint")
                .mockResolvedValue("http://sts/par");
            const postFormMock = vi.spyOn(subject["_jsonService"], "postForm")
                .mockResolvedValue({
                    request_uri: "urn:ietf:params:oauth:request_uri:res",
                    expires_in: 60,
                });

            const inputParams = new URLSearchParams();
            inputParams.append("client_id", "client_id");
            inputParams.append("resource", "urn:a");
            inputParams.append("resource", "urn:b");

            // act
            await subject.pushAuthorizationRequest(inputParams);

            // assert
            const sentBody = postFormMock.mock.calls[0][1].body;
            expect(sentBody.getAll("resource")).toEqual(["urn:a", "urn:b"]);
        });

        it("should reject if request_uri is present in form params", async () => {
            // arrange
            const inputParams = new URLSearchParams({
                client_id: "client_id",
                request_uri: "urn:ietf:params:oauth:request_uri:forbidden",
            });

            // act & assert
            await expect(subject.pushAuthorizationRequest(inputParams))
                .rejects.toThrow(/request_uri/);
        });

        it.each([
            { label: "null payload", payload: null },
            { label: "array payload", payload: [] },
            { label: "missing request_uri", payload: { expires_in: 60 } },
            { label: "empty request_uri", payload: { request_uri: "   ", expires_in: 60 } },
            { label: "non-string request_uri", payload: { request_uri: 123, expires_in: 60 } },
            { label: "missing expires_in", payload: { request_uri: "urn:req:1" } },
            { label: "zero expires_in", payload: { request_uri: "urn:req:1", expires_in: 0 } },
            { label: "negative expires_in", payload: { request_uri: "urn:req:1", expires_in: -1 } },
            { label: "fractional expires_in (60.5)", payload: { request_uri: "urn:req:1", expires_in: 60.5 } },
            { label: "fractional expires_in (0.5)", payload: { request_uri: "urn:req:1", expires_in: 0.5 } },
            { label: "Infinity expires_in", payload: { request_uri: "urn:req:1", expires_in: Number.POSITIVE_INFINITY } },
            { label: "NaN expires_in", payload: { request_uri: "urn:req:1", expires_in: Number.NaN } },
            { label: "string expires_in", payload: { request_uri: "urn:req:1", expires_in: "60" } },
        ])("should reject malformed PAR response ($label)", async ({ payload }) => {
            // arrange
            vi.spyOn(subject["_metadataService"], "getPushedAuthorizationRequestEndpoint")
                .mockResolvedValue("http://sts/par");
            vi.spyOn(subject["_jsonService"], "postForm")
                .mockResolvedValue(payload as unknown as Record<string, unknown>);

            // act & assert
            await expect(subject.pushAuthorizationRequest(new URLSearchParams({ client_id: "client_id" })))
                .rejects.toThrow(/Invalid pushed authorization response/);
        });

        it("should throw descriptive Invalid pushed authorization response error (not TypeError) when 201 JSON body is null", async () => {
            // arrange
            vi.spyOn(subject["_metadataService"], "getPushedAuthorizationRequestEndpoint")
                .mockResolvedValue("http://sts/par");
            vi.mocked(fetch).mockResolvedValueOnce({
                status: 201,
                ok: true,
                headers: new Headers({ "Content-Type": "application/json" }),
                text: () => Promise.resolve("null"),
            } as Response);

            // act
            let caught: unknown;
            try {
                await subject.pushAuthorizationRequest(new URLSearchParams({ client_id: "client_id" }));
            } catch (err) {
                caught = err;
            }

            // assert
            expect(caught).toBeInstanceOf(Error);
            expect(caught).not.toBeInstanceOf(TypeError);
            expect((caught as Error).message).toMatch(/Invalid pushed authorization response/);
        });

        it("should reject non-integer expires_in with positive integer message when 201 JSON body has float expires_in", async () => {
            // arrange
            vi.spyOn(subject["_metadataService"], "getPushedAuthorizationRequestEndpoint")
                .mockResolvedValue("http://sts/par");
            vi.mocked(fetch).mockResolvedValueOnce({
                status: 201,
                ok: true,
                headers: new Headers({ "Content-Type": "application/json" }),
                text: () => Promise.resolve(JSON.stringify({
                    request_uri: "urn:ietf:params:oauth:request_uri:float",
                    expires_in: 12.34,
                })),
            } as Response);

            // act & assert
            await expect(subject.pushAuthorizationRequest(new URLSearchParams({ client_id: "client_id" })))
                .rejects.toThrow("Invalid pushed authorization response: expires_in must be a positive integer");
        });
    });
});
