// Copyright (c) Brock Allen & Dominick Baier. All rights reserved.
// Licensed under the Apache License, Version 2.0. See LICENSE in the project root for license information.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { MetadataService } from "./MetadataService";
import { type OidcClientSettings, OidcClientSettingsStore } from "./OidcClientSettings";

describe("MetadataService", () => {
    let settings: OidcClientSettings;
    let subject: MetadataService;

    beforeEach(() => {
        settings = {
            authority: "authority",
            client_id: "client",
            redirect_uri: "redirect",
        };
        subject = new MetadataService(new OidcClientSettingsStore(settings));
    });

    describe("resetSigningKeys", () => {
        it("should reset signing keys", () => {
            // arrange
            subject["_signingKeys"] = [{ a: "b" }];

            // act
            subject.resetSigningKeys();

            // assert
            expect(subject["_signingKeys"]).toBeNull();
        });
    });

    describe("getMetadata", () => {
        it("should use metadata on settings", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadata: { issuer: "test" },
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));

            // act
            const result = await subject.getMetadata();

            // assert
            expect(result).toEqual({ issuer: "test" });
        });

        it("should calculate metadataUrl from authority", async () => {
            // arrange
            const jsonService = subject["_jsonService"]; // access private member
            const getJsonMock = vi.spyOn(jsonService, "getJson")
                .mockResolvedValue({ foo: "bar" });

            // act
            await subject.getMetadata();

            // assert
            expect(getJsonMock).toHaveBeenCalledWith("authority/.well-known/openid-configuration", { credentials: "same-origin", timeoutInSeconds: undefined } );
        });

        it("should fail when no authority or metadataUrl configured", async () => {
            // arrange
            settings = {
                authority: "",
                client_id: "client",
                redirect_uri: "redirect",
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));

            // act
            await expect(subject.getMetadata())
                // assert
                .rejects.toThrow(/No authority or metadataUrl/);
        });

        it("should use metadataUrl to make json call", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadataUrl: "http://sts/metadata",
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));
            const jsonService = subject["_jsonService"]; // access private member
            const getJsonMock = vi.spyOn(jsonService, "getJson")
                .mockResolvedValue({ foo: "bar" });

            // act
            await subject.getMetadata();

            // assert
            expect(getJsonMock).toHaveBeenCalledWith("http://sts/metadata", { credentials: "same-origin", timeoutInSeconds: undefined });
        });

        it("should return metadata from json call", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadataUrl: "http://sts/metadata",
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));
            const jsonService = subject["_jsonService"]; // access private member
            const json = { "test": "data" };
            vi.spyOn(jsonService, "getJson").mockImplementation(() => Promise.resolve(json));

            // act
            const result = await subject.getMetadata();

            // assert
            expect(result).toEqual(json);
        });

        it("should cache metadata from json call", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadataUrl: "http://sts/metadata",
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));
            const jsonService = subject["_jsonService"]; // access private member
            const json = { test: "value" };
            vi.spyOn(jsonService, "getJson").mockImplementation(() => Promise.resolve(json));

            // act
            await subject.getMetadata();

            // assert
            const _metadata = subject["_metadata"]; // access private member
            expect(_metadata).toEqual(json);
        });

        it("should merge metadata from seed", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadataUrl: "http://sts/metadata",
                metadataSeed: { issuer: "one" },
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));
            const jsonService = subject["_jsonService"]; // access private member
            vi.spyOn(jsonService, "getJson").mockImplementation(() => Promise.resolve({ issuer: "two", jwks_uri: "two" }));

            // act
            const result = await subject.getMetadata();

            // assert
            expect(result).toEqual({ issuer: "one", jwks_uri: "two" });
            const _metadata = subject["_metadata"]; // access private member
            expect(_metadata).toEqual({ issuer: "one", jwks_uri: "two" });
        });

        it("should fail if json call fails", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadataUrl: "http://sts/metadata",
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));
            const error = new Error("test");
            const jsonService = subject["_jsonService"]; // access private member
            vi.spyOn(jsonService, "getJson").mockRejectedValue(error);

            // act
            await expect(subject.getMetadata())
                // assert
                .rejects.toThrow(error);
        });

        it("should use getRequestCredentials to make json call when set", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadataUrl: "http://sts/metadata",
                fetchRequestCredentials: "include",
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));
            const jsonService = subject["_jsonService"]; // access private member
            const getJsonMock = vi.spyOn(jsonService, "getJson")
                .mockResolvedValue({ foo: "bar" });

            // act
            await subject.getMetadata();

            // assert
            expect(getJsonMock).toHaveBeenCalledWith("http://sts/metadata", { credentials: "include", timeoutInSeconds: undefined });
        });
    });

    describe("getIssuer", () => {
        it("should use metadata on settings", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadata: {
                    issuer: "test",
                },
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));

            // act
            const result = await subject.getIssuer();

            // assert
            expect(result).toEqual("test");
        });

        it("should fail if no data on metadata", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadata: {
                },
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));

            // act
            await expect(subject.getIssuer())
                // assert
                .rejects.toThrow(/issuer/);
        });

        it("should fail if json call to load metadata fails", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadataUrl: "http://sts/metadata",
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));
            const error = new Error("test");
            const jsonService = subject["_jsonService"]; // access private member
            vi.spyOn(jsonService, "getJson").mockRejectedValue(error);

            // act
            await expect(subject.getIssuer())
                // assert
                .rejects.toThrow(error);
        });

        it("should return value from", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadata: {
                    issuer: "http://sts",
                },
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));

            // act
            const result = await subject.getIssuer();

            // assert
            expect(result).toEqual("http://sts");
        });
    });

    describe("getAuthorizationEndpoint", () => {
        it("should return value from metadata", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadata: {
                    authorization_endpoint: "http://sts/authorize",
                },
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));

            // act
            const result = await subject.getAuthorizationEndpoint();

            // assert
            expect(result).toEqual("http://sts/authorize");
        });
    });

    describe("getUserInfoEndpoint", () => {
        it("should return value from", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadata: {
                    userinfo_endpoint: "http://sts/userinfo",
                },
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));

            // act
            const result = await subject.getUserInfoEndpoint();

            // assert
            expect(result).toEqual("http://sts/userinfo");
        });
    });

    describe("getTokenEndpoint", () => {
        it("should return value from", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadata: {
                    token_endpoint: "http://sts/tokeninfo",
                },
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));

            // act
            const result = await subject.getTokenEndpoint();

            // assert
            expect(result).toEqual("http://sts/tokeninfo");
        });
    });

    describe("getCheckSessionIframe", () => {
        it("should return value from", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadata: {
                    check_session_iframe: "http://sts/check_session",
                },
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));

            // act
            const result = await subject.getCheckSessionIframe();

            // assert
            expect(result).toEqual("http://sts/check_session");
        });

        it("should support optional value", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadata: {
                },
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));

            // act
            const result = await subject.getCheckSessionIframe();

            // assert
            expect(result).toBeUndefined();
        });
    });

    describe("getEndSessionEndpoint", () => {
        it("should return value from", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadata: {
                    end_session_endpoint: "http://sts/signout",
                },
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));

            // act
            const result = await subject.getEndSessionEndpoint();

            // assert
            expect(result).toEqual("http://sts/signout");
        });

        it("should support optional value", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadata: {
                },
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));

            // act
            const result = await subject.getEndSessionEndpoint();

            // assert
            expect(result).toBeUndefined();
        });
    });

    describe("getRevocationEndpoint", () => {
        it("should return value from", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadata: {
                    revocation_endpoint: "http://sts/revocation",
                },
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));

            // act
            const result = await subject.getRevocationEndpoint();

            // assert
            expect(result).toEqual("http://sts/revocation");
        });

        it("should support optional value", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadata: {
                },
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));

            // act
            const result = await subject.getRevocationEndpoint();

            // assert
            expect(result).toBeUndefined();
        });
    });

    describe("getPushedAuthorizationRequestEndpoint", () => {
        it("should return value from static metadata", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadata: {
                    pushed_authorization_request_endpoint: "http://sts/par",
                },
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));

            // act
            const result = await subject.getPushedAuthorizationRequestEndpoint();

            // assert
            expect(result).toEqual("http://sts/par");
        });

        it("should return value from discovery json and metadataSeed", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadataSeed: {
                    pushed_authorization_request_endpoint: "http://sts/seeded-par",
                },
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));
            const jsonService = subject["_jsonService"];
            vi.spyOn(jsonService, "getJson").mockResolvedValue({
                issuer: "http://sts",
            });

            // act
            const result = await subject.getPushedAuthorizationRequestEndpoint();

            // assert
            expect(result).toEqual("http://sts/seeded-par");
        });

        it("should return undefined when omitted or empty", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadata: {},
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));

            // act & assert
            await expect(subject.getPushedAuthorizationRequestEndpoint()).resolves.toBeUndefined();

            settings.metadata = { pushed_authorization_request_endpoint: "   " };
            subject = new MetadataService(new OidcClientSettingsStore(settings));
            await expect(subject.getPushedAuthorizationRequestEndpoint()).resolves.toBeUndefined();
        });
    });

    describe("getRequirePushedAuthorizationRequests", () => {
        it("should return true when metadata value is true", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadata: {
                    require_pushed_authorization_requests: true,
                },
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));

            // act & assert
            await expect(subject.getRequirePushedAuthorizationRequests()).resolves.toBe(true);
        });

        it("should return false when false, omitted, or non-boolean", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadata: {
                    require_pushed_authorization_requests: false,
                },
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));
            await expect(subject.getRequirePushedAuthorizationRequests()).resolves.toBe(false);

            settings.metadata = {};
            subject = new MetadataService(new OidcClientSettingsStore(settings));
            await expect(subject.getRequirePushedAuthorizationRequests()).resolves.toBe(false);

            subject = new MetadataService(new OidcClientSettingsStore({
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
            }));
            vi.spyOn(subject["_jsonService"], "getJson").mockResolvedValue({
                require_pushed_authorization_requests: "true",
            });
            await expect(subject.getRequirePushedAuthorizationRequests()).resolves.toBe(false);
        });
    });

    describe("getSigningKeys", () => {
        it("should use signingKeys on settings", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                signingKeys: [{ kid: "test" }],
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));

            // act
            const result = await subject.getSigningKeys();

            // assert
            expect(result).toEqual([{ kid: "test" }]);
        });

        it("should fail if metadata does not have jwks_uri", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadata: { issuer: "test" },
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));

            // act
            await expect(subject.getSigningKeys())
                // assert
                .rejects.toThrow(/jwks_uri/);
        });

        it("should fail if keys missing on keyset from jwks_uri", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadata: {
                    jwks_uri: "http://sts/metadata/keys",
                },
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));
            const jsonService = subject["_jsonService"]; // access private member
            vi.spyOn(jsonService, "getJson").mockImplementation(() => Promise.resolve({}));

            // act
            await expect(subject.getSigningKeys())
                // assert
                .rejects.toThrow(/keyset/);
        });

        it("should make json call to jwks_uri", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadata: {
                    jwks_uri: "http://sts/metadata/keys",
                },
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));
            const jsonService = subject["_jsonService"]; // access private member
            const json = {
                keys: [{
                    use:"sig",
                    kid:"test",
                }],
            };
            const getJsonMock = vi.spyOn(jsonService, "getJson")
                .mockImplementation(() => Promise.resolve(json));

            // act
            await subject.getSigningKeys();

            // assert
            expect(getJsonMock).toHaveBeenCalledWith("http://sts/metadata/keys", { "timeoutInSeconds": undefined });
        });

        it("should return keys from jwks_uri", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadata: {
                    jwks_uri: "http://sts/metadata/keys",
                },
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));
            const jsonService = subject["_jsonService"]; // access private member
            const expectedKeys = [{
                use:"sig",
                kid:"test",
            }];
            const json = {
                keys: expectedKeys,
            };
            vi.spyOn(jsonService, "getJson").mockImplementation(() => Promise.resolve(json));

            // act
            const result = await subject.getSigningKeys();

            // assert
            expect(result).toEqual(expectedKeys);
        });

        it("should cache keys from json call", async () => {
            // arrange
            settings = {
                authority: "authority",
                client_id: "client",
                redirect_uri: "redirect",
                metadata: {
                    jwks_uri: "http://sts/metadata/keys",
                },
            };
            subject = new MetadataService(new OidcClientSettingsStore(settings));
            const jsonService = subject["_jsonService"]; // access private member
            const expectedKeys = [{
                use:"sig",
                kid:"test",
            }];
            const json = {
                keys: expectedKeys,
            };
            vi.spyOn(jsonService, "getJson").mockImplementation(() => Promise.resolve(json));

            // act
            await subject.getSigningKeys();

            // assert
            const _signingKeys = subject["_signingKeys"]; // access private member
            expect(_signingKeys).toEqual(expectedKeys);
        });
    });
});
