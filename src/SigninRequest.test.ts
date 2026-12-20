// Copyright (c) Brock Allen & Dominick Baier. All rights reserved.
// Licensed under the Apache License, Version 2.0. See LICENSE in the project root for license information.

import { describe, beforeEach, it, expect } from "vitest";
import {
    SigninRequest,
    type SigninRequestCreateArgs,
    prepareSigninRequest,
    createPushedSigninRequest,
} from "./SigninRequest";
import { URL_STATE_DELIMITER } from "./utils";

describe("SigninRequest", () => {

    let subject: SigninRequest;
    let settings: SigninRequestCreateArgs;

    beforeEach(async () => {
        settings = {
            url: "http://sts/signin",
            client_id: "client",
            redirect_uri: "http://app",
            response_type: "code",
            scope: "openid",
            authority : "op",
            state_data: { data: "test" },
        };
        subject = await SigninRequest.create(settings);
    });

    describe("constructor", () => {
        it.each(["url", "client_id", "redirect_uri", "response_type", "scope", "authority"])("should require a %s param", async (param) => {
            // arrange
            Object.assign(settings, { [param]: undefined });

            // act
            await expect(() => SigninRequest.create(settings))
                // assert
                .rejects.toThrow(param);
        });
    });

    describe("url", () => {
        let url: string;

        beforeEach(async () => {
            url = subject.url;
        });

        it("should include url", () => {
            // assert
            expect(url.indexOf("http://sts/signin")).toEqual(0);
        });

        it("should include client_id", () => {
            // assert
            expect(url).toContain("client_id=client");
        });

        it("should include redirect_uri", () => {
            // assert
            expect(url).toContain("redirect_uri=" + encodeURIComponent("http://app"));
        });

        it("should include response_type", () => {
            // assert
            expect(url).toContain("response_type=code");
        });

        it("should include scope", () => {
            // assert
            expect(url).toContain("scope=openid");
        });

        it("should not include scope if omitScopeWhenRequesting is true", async () => {
            // arrange
            settings.omitScopeWhenRequesting = true;

            // act
            subject = await SigninRequest.create(settings);
            url = subject.url;

            // assert
            expect(url).not.toContain("scope");
        });

        it("should include state", () => {
            // assert
            expect(url).toContain("state=" + subject.state.id);
        });

        it("should include prompt", async () => {
            // arrange
            settings.prompt = "foo";

            // act
            subject = await SigninRequest.create(settings);
            url = subject.url;

            // assert
            expect(url).toContain("prompt=foo");
        });

        it("should include display", async () => {
            // arrange
            settings.display = "foo";

            // act
            subject = await SigninRequest.create(settings);
            url = subject.url;

            // assert
            expect(url).toContain("display=foo");
        });

        it("should include max_age", async () => {
            // arrange
            settings.max_age = 42;

            // act
            subject = await SigninRequest.create(settings);
            url = subject.url;

            // assert
            expect(url).toContain("max_age=42");
        });

        it("should include ui_locales", async () => {
            // arrange
            settings.ui_locales = "foo";

            // act
            subject = await SigninRequest.create(settings);
            url = subject.url;

            // assert
            expect(url).toContain("ui_locales=foo");
        });

        it("should include id_token_hint", async () => {
            // arrange
            settings.id_token_hint = "foo";

            // act
            subject = await SigninRequest.create(settings);
            url = subject.url;

            // assert
            expect(url).toContain("id_token_hint=foo");
        });

        it("should include login_hint", async () => {
            // arrange
            settings.login_hint = "foo";

            // act
            subject = await SigninRequest.create(settings);
            url = subject.url;

            // assert
            expect(url).toContain("login_hint=foo");
        });

        it("should include acr_values", async () => {
            // arrange
            settings.acr_values = "foo";

            // act
            subject = await SigninRequest.create(settings);
            url = subject.url;

            // assert
            expect(url).toContain("acr_values=foo");
        });

        it("should include a resource", async () => {
            // arrange
            settings.resource = "foo";

            // act
            subject = await SigninRequest.create(settings);
            url = subject.url;

            // assert
            expect(url).toContain("resource=foo");
        });

        it("should include multiple resources", async () => {
            // arrange
            settings.resource = ["foo", "bar"];

            // act
            subject = await SigninRequest.create(settings);
            url = subject.url;

            // assert
            expect(url).toContain("resource=foo&resource=bar");
        });

        it("should include response_mode", async () => {
            // arrange
            settings.response_mode = "fragment";

            // act
            subject = await SigninRequest.create(settings);
            url = subject.url;

            // assert
            expect(url).toContain("response_mode=fragment");
        });

        it("should include request", async () => {
            // arrange
            settings.request = "foo";

            // act
            subject = await SigninRequest.create(settings);
            url = subject.url;

            // assert
            expect(url).toContain("request=foo");
        });

        it("should include request_uri", async () => {
            // arrange
            settings.request_uri = "foo";

            // act
            subject = await SigninRequest.create(settings);
            url = subject.url;

            // assert
            expect(url).toContain("request_uri=foo");
        });

        it("should include extra query params", async () => {
            // arrange
            settings.extraQueryParams = {
                "hd": "domain.com",
                "foo": "bar",
            };

            // act
            subject = await SigninRequest.create(settings);
            url = subject.url;

            // assert
            expect(url).toContain("hd=domain.com&foo=bar");
        });

        it("should store extra token params in state", async () => {
            // arrange
            settings.extraTokenParams = {
                "resourceServer": "abc",
            };

            // act
            subject = await SigninRequest.create(settings);

            // assert
            expect(subject.state.extraTokenParams).toEqual({
                "resourceServer": "abc",
            });
        });

        it("should include code flow params", async () => {
            // arrange
            settings.response_type = "code";

            // act
            subject = await SigninRequest.create(settings);
            url = subject.url;

            // assert
            expect(url).toContain("code_challenge=");
            expect(url).toContain("code_challenge_method=S256");
        });

        it("should include nonce", async () => {
            // arrange
            settings.nonce = "random_nonce";

            // act
            subject = await SigninRequest.create(settings);
            url = subject.url;

            // assert
            expect(url).toContain("nonce=");
        });

        it("should store nonce in state", async () => {
            // arrange
            settings.nonce = "random_nonce";

            // act
            subject = await SigninRequest.create(settings);

            // assert
            expect(subject.state.nonce).toEqual("random_nonce");
        });

        it("should include url_state", async () => {
            // arrange
            settings.url_state = "foo";

            // act
            subject = await SigninRequest.create(settings);

            // assert
            expect(subject.url).toContain("state=" + subject.state.id + encodeURIComponent(URL_STATE_DELIMITER + "foo"));
        });

        it("should include dpop_jkt", async () => {
            // arrange
            settings.dpopJkt = "foo";

            // act
            subject = await SigninRequest.create(settings);

            // assert
            expect(subject.url).toContain("dpop_jkt=foo");
        });
    });

    describe("pushed authorization request", () => {
        it("should build pushed SigninRequest URL with only client_id and request_uri while preserving state and static query params", async () => {
            // arrange
            const parArgs: SigninRequestCreateArgs = {
                ...settings,
                url: "http://sts/signin?tenant=acme",
                nonce: "nonce-123",
                prompt: "login",
                resource: ["urn:res:a", "urn:res:b"],
                extraQueryParams: { custom_param: "val" },
                extraTokenParams: { token_extra: "tok" },
                response_mode: "query",
                dpopJkt: "jkt-thumbprint",
            };

            // act
            const { state, params } = await prepareSigninRequest(parArgs);
            const pushed = createPushedSigninRequest({
                url: parArgs.url,
                client_id: parArgs.client_id,
                request_uri: "urn:ietf:params:oauth:request_uri:6esc_11ACC5bwc014ltc14eY22c",
                state,
            });

            // assert
            expect(pushed).toBeInstanceOf(SigninRequest);
            const redirectUrl = new URL(pushed.url);
            expect(Array.from(redirectUrl.searchParams.keys())).toEqual(["tenant", "client_id", "request_uri"]);
            expect(redirectUrl.searchParams.get("tenant")).toBe("acme");
            expect(redirectUrl.searchParams.get("client_id")).toBe("client");
            expect(redirectUrl.searchParams.get("request_uri")).toBe("urn:ietf:params:oauth:request_uri:6esc_11ACC5bwc014ltc14eY22c");
            expect(pushed.url).toContain("request_uri=urn%3Aietf%3Aparams%3Aoauth%3Arequest_uri%3A6esc_11ACC5bwc014ltc14eY22c");

            // Params pushed to PAR body include everything and omit code_verifier / extraTokenParams
            expect(params.get("client_id")).toBe("client");
            expect(params.get("redirect_uri")).toBe("http://app");
            expect(params.get("response_type")).toBe("code");
            expect(params.get("scope")).toBe("openid");
            expect(params.get("state")).toBe(state.id);
            expect(params.get("nonce")).toBe("nonce-123");
            expect(params.get("prompt")).toBe("login");
            expect(params.get("custom_param")).toBe("val");
            expect(params.get("dpop_jkt")).toBe("jkt-thumbprint");
            expect(params.get("code_challenge")).toBe(state.code_challenge);
            expect(params.get("code_challenge_method")).toBe("S256");
            expect(params.getAll("resource")).toEqual(["urn:res:a", "urn:res:b"]);
            expect(params.has("code_verifier")).toBe(false);
            expect(params.has("token_extra")).toBe(false);

            // State retains PKCE verifier, nonce, redirect_uri, extraTokenParams, response_mode
            expect(pushed.state.id).toBe(state.id);
            expect(pushed.state.code_verifier).toBeDefined();
            expect(pushed.state.nonce).toBe("nonce-123");
            expect(pushed.state.redirect_uri).toBe("http://app");
            expect(pushed.state.extraTokenParams).toEqual({ token_extra: "tok" });
            expect(pushed.state.response_mode).toBe("query");
        });
    });
});
