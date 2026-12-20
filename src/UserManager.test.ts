// Copyright (c) Brock Allen & Dominick Baier. All rights reserved.
// Licensed under the Apache License, Version 2.0. See LICENSE in the project root for license information.

import {
    RedirectNavigator,
    type PopupWindow,
    PopupNavigator,
    IFrameNavigator,
    type NavigateResponse,
} from "./navigators";
import type { SigninResponse } from "./SigninResponse";
import type { SignoutResponse } from "./SignoutResponse";
import { UserManager, type SigninPopupArgs, type SigninRedirectArgs, type SigninSilentArgs, type SignoutSilentArgs, type SignoutPopupArgs } from "./UserManager";
import { UserManagerSettingsStore } from "./UserManagerSettings";
import { User } from "./User";
import type { UserProfile } from "./User";
import { WebStorageStateStore } from "./WebStorageStateStore";
import type { SigninState } from "./SigninState";
import type { State } from "./State";

import { CryptoUtils } from "./utils";
import { IndexedDbDPoPStore } from "./IndexedDbDPoPStore";
import { DPoPState } from "./DPoPStore";
import { beforeEach, describe, expect, it, vi } from "vitest";

describe("UserManager", () => {
    let userStoreMock: WebStorageStateStore;

    let subject: UserManager;

    beforeEach(() => {
        localStorage.clear();

        userStoreMock = new WebStorageStateStore();

        subject = new UserManager({
            authority: "http://sts/oidc",
            client_id: "client",
            redirect_uri: "http://app/cb",
            monitorSession : false,
            userStore: userStoreMock,
            metadata: {
                authorization_endpoint: "http://sts/oidc/authorize",
                end_session_endpoint:  "http://sts/oidc/logout",
                token_endpoint: "http://sts/oidc/token",
                revocation_endpoint: "http://sts/oidc/revoke",
            },
        });
    });

    describe("constructor", () => {
        it("should accept settings", () => {
            // act
            expect(subject.settings.client_id).toEqual("client");
        });

        it.each([
            { monitorSession: true, message: "should" },
            { monitorSession: false, message: "should not" },
        ])("when monitorSession is $monitorSession $message init sessionMonitor", (args) => {
            // arrange
            const settings = { ...subject.settings, monitorSession: args.monitorSession };

            // act
            subject= new UserManager(settings);

            // assert
            const sessionMonitor = subject["_sessionMonitor"];
            if (args.monitorSession) {
                expect(sessionMonitor).toBeDefined();
            } else {
                expect(sessionMonitor).toBeNull();
            }
        });

        it("should accept redirectNavigator", () => {
            // arrange
            const customRedirectNavigator = new RedirectNavigator(subject.settings);

            // act
            subject = new UserManager(subject.settings, customRedirectNavigator);

            // assert
            expect(subject["_redirectNavigator"]).toBe(customRedirectNavigator);
        });

        it("should accept popupNavigator", () => {
            // arrange
            const customPopupNavigator = new PopupNavigator(subject.settings);

            subject = new UserManager(subject.settings, undefined, customPopupNavigator);

            // assert
            expect(subject["_popupNavigator"]).toBe(customPopupNavigator);
        });

        it("should accept iframeNavigator", () => {
            // arrange
            const customiframeNavigator = new IFrameNavigator(subject.settings);

            // act
            subject = new UserManager(subject.settings, undefined, undefined, customiframeNavigator);

            // assert
            expect(subject["_iframeNavigator"]).toBe(customiframeNavigator);
        });
    });

    describe("settings", () => {
        it("should be UserManagerSettings", () => {
            // act & assert
            expect(subject.settings).toBeInstanceOf(UserManagerSettingsStore);
        });
    });

    describe("getUser", () => {
        it("should be able to call getUser without recursion", async () => {
            // arrange
            subject.events.addUserLoaded(async () => {
                await subject.getUser();
            });

            // act
            await subject.events.load({} as User);
        });

        it("should return user if there is a user stored", async () => {
            // arrange
            const user = new User({
                access_token: "access_token",
                token_type: "token_type",
                profile: {} as UserProfile,
            });
            subject["_loadUser"] = vi.fn().mockReturnValue(user);
            const loadMock = vi.spyOn(subject["_events"], "load");

            // act
            const result = await subject.getUser();

            // assert
            expect(result).toEqual(user);
            expect(loadMock).toHaveBeenCalledWith(user, false);
        });

        it("should execute callbacks for userLoaded event if there is a user stored and the raiseEvent parameter is true", async () => {
            // arrange
            const user = new User({
                access_token: "access_token",
                token_type: "token_type",
                profile: {} as UserProfile,
            });
            subject["_loadUser"] = vi.fn().mockReturnValue(user);
            const cb = vi.fn();
            subject.events.addUserLoaded(cb);

            // act
            await subject.getUser(true);

            // assert
            expect(cb).toHaveBeenCalled();
        });

        it("should not execute callbacks for userLoaded event if there is a user stored and the raiseEvent parameter is false", async () => {
            // arrange
            const user = new User({
                access_token: "access_token",
                token_type: "token_type",
                profile: {} as UserProfile,
            });
            subject["_loadUser"] = vi.fn().mockReturnValue(user);
            const cb = vi.fn();
            subject.events.addUserLoaded(cb);

            // act
            await subject.getUser(false);

            // assert
            expect(cb).not.toHaveBeenCalled();
        });

        it("should not execute callbacks for userLoaded event if there is a user stored and the raiseEvent parameter is not defined", async () => {
            // arrange
            const user = new User({
                access_token: "access_token",
                token_type: "token_type",
                profile: {} as UserProfile,
            });
            subject["_loadUser"] = vi.fn().mockReturnValue(user);
            const cb = vi.fn();
            subject.events.addUserLoaded(cb);

            // act
            await subject.getUser();

            // assert
            expect(cb).not.toHaveBeenCalled();
        });

        it("should return null if there is no user stored", async () => {
            // arrange
            subject["_loadUser"] = vi.fn().mockReturnValue(null);
            const loadMock = vi.spyOn(subject["_events"], "load");

            // act
            const result = await subject.getUser();

            // assert
            expect(result).toBeNull();
            expect(loadMock).not.toHaveBeenCalled();
        });
    });

    describe("removeUser", () => {
        it("should remove user from store and event unload", async () => {
            // arrange
            const storeUserMock = vi.spyOn(subject, "storeUser");
            const unloadMock = vi.spyOn(subject["_events"], "unload");

            // act
            await subject.removeUser();

            // assert
            expect(storeUserMock).toHaveBeenCalledWith(null);
            expect(unloadMock).toHaveBeenCalled();
        });
    });

    describe("removeUser", () => {
        it("should remove user from store", async () => {
            // arrange
            const storeUserMock = vi.spyOn(subject, "storeUser");
            const unloadMock = vi.spyOn(subject["_events"], "unload");
            // act
            await subject.removeUser();

            // assert
            expect(storeUserMock).toHaveBeenCalledWith(null);
            expect(unloadMock).toHaveBeenCalled();
        });

        it("should remove dpop key from store if DPoP enabled", async () => {
            // arrange
            subject = new UserManager({
                authority: "http://sts/oidc",
                client_id: "client",
                redirect_uri: "http://app/cb",
                monitorSession : false,
                userStore: userStoreMock,
                metadata: {
                    authorization_endpoint: "http://sts/oidc/authorize",
                    end_session_endpoint:  "http://sts/oidc/logout",
                    token_endpoint: "http://sts/oidc/token",
                    revocation_endpoint: "http://sts/oidc/revoke",
                },
                dpop: {
                    bind_authorization_code: false,
                    store: new IndexedDbDPoPStore(),
                },
            });

            const storeUserMock = vi.spyOn(subject, "storeUser");
            const unloadMock = vi.spyOn(subject["_events"], "unload");

            const dpopStoreMock = vi.spyOn(subject.settings.dpop!.store, "remove");

            // act
            await subject.removeUser();

            // assert
            expect(storeUserMock).toHaveBeenCalledWith(null);
            expect(unloadMock).toHaveBeenCalled();
            expect(dpopStoreMock).toHaveBeenCalled();
        });
    });

    describe("revokeTokens", () => {
        it("should revoke the token types specified", async () => {
            // arrange
            const user = {
                access_token: "foo",
                refresh_token: "bar",
            };
            subject["_loadUser"] = vi.fn().mockReturnValue(user);
            const revokeSpy = vi.spyOn(subject["_client"], "revokeToken").mockResolvedValue(undefined);
            const storeUserSpy = vi.spyOn(subject, "storeUser").mockResolvedValue(undefined);

            // act
            await subject.revokeTokens(["access_token", "refresh_token"]);

            // assert
            expect(revokeSpy).toHaveBeenNthCalledWith(1, "foo", "access_token");
            expect(revokeSpy).toHaveBeenNthCalledWith(2, "bar", "refresh_token");
            expect(user).toMatchObject({
                access_token: "foo",
                refresh_token: null,
            });
            expect(storeUserSpy).toHaveBeenCalled();
        });

        it("should skip revoking absent token types", async () => {
            // arrange
            subject["_loadUser"] = vi.fn().mockReturnValue({
                access_token: "foo",
            });
            const revokeSpy = vi.spyOn(subject["_client"], "revokeToken").mockResolvedValue(undefined);
            vi.spyOn(subject, "storeUser").mockResolvedValue(undefined);

            // act
            await subject.revokeTokens(["access_token", "refresh_token"]);

            // assert
            expect(revokeSpy).toHaveBeenCalledTimes(1);
            expect(revokeSpy).not.toHaveBeenCalledWith(expect.anything(), "refresh_token");
        });

        it("should succeed with no user session", async () => {
            // act
            await expect(subject.revokeTokens())
                // assert
                .resolves.toBe(undefined);
        });
    });

    describe("signinRedirect", () => {
        it("should redirect the browser to the authorize url", async () => {
            // act
            await subject.signinRedirect();

            // assert
            expect(window.location.assign).toHaveBeenCalledWith(
                expect.stringContaining(subject.settings.metadata!.authorization_endpoint!),
            );
            const [location] = vi.mocked(window.location.assign).mock.calls[0];
            const state = new URL(location).searchParams.get("state");
            const item = await userStoreMock.get(state!);
            expect(JSON.parse(item!)).toHaveProperty("request_type", "si:r");
        });

        it("should pass navigator params to navigator", async () => {
            // arrange
            const prepareMock = vi.spyOn(subject["_redirectNavigator"], "prepare");
            subject["_signinStart"] = vi.fn();
            const navParams: SigninRedirectArgs = {
                redirectMethod: "assign",
            };

            // act
            await subject.signinRedirect(navParams);

            // assert
            expect(prepareMock).toHaveBeenCalledWith(navParams);
        });

        it("should pass extra args to _signinStart", async () => {
            // arrange
            vi.spyOn(subject["_redirectNavigator"], "prepare");
            subject["_signinStart"] = vi.fn();
            const extraArgs: SigninRedirectArgs = {
                extraQueryParams: { q : "q" },
                extraTokenParams: { t: "t" },
                state: "state",
                nonce: "random_nonce",
                redirect_uri: "http://app/extra_callback",
                prompt: "login",
                url_state: "url_state",
            };

            // act
            await subject.signinRedirect(extraArgs);

            // assert
            expect(subject["_signinStart"]).toHaveBeenCalledWith(
                {
                    request_type: "si:r",
                    ...extraArgs,
                },
                expect.objectContaining({
                    close: expect.any(Function),
                    navigate: expect.any(Function),
                }),
            );
        });

        it("should pass dpopJkt to _signin if dpop.bind_authorization_code is true", async () => {
            // arrange
            subject = new UserManager({
                authority: "http://sts/oidc",
                client_id: "client",
                redirect_uri: "http://app/cb",
                monitorSession : false,
                userStore: userStoreMock,
                metadata: {
                    authorization_endpoint: "http://sts/oidc/authorize",
                    end_session_endpoint:  "http://sts/oidc/logout",
                    token_endpoint: "http://sts/oidc/token",
                    revocation_endpoint: "http://sts/oidc/revoke",
                },
                dpop: {
                    bind_authorization_code: true,
                    store: new IndexedDbDPoPStore(),
                },
            });
            vi.spyOn(subject["_redirectNavigator"], "prepare");
            subject["_signinStart"] = vi.fn();

            const generateDPoPJktSpy = vi.spyOn(subject, "generateDPoPJkt");

            const keyPair = await CryptoUtils.generateDPoPKeys();

            await subject.settings.dpop?.store?.set("client", new DPoPState(keyPair));

            // act
            await subject.signinRedirect();

            // assert
            expect(generateDPoPJktSpy).toHaveBeenCalled();
            expect(subject["_signinStart"]).toHaveBeenCalledWith({
                request_type: "si:r",
                dpopJkt: expect.any(String),
            }, expect.any(Object));
        });
    });

    describe("signinRedirectCallback", () => {
        it("should return a user", async () => {
            // arrange
            const spy = vi.spyOn(subject["_client"], "processSigninResponse")
                .mockResolvedValue({} as SigninResponse);

            // act
            const user = await subject.signinRedirectCallback("http://app/cb?state=test&code=code");

            // assert
            expect(user).toBeInstanceOf(User);
            spy.mockRestore();
        });
    });

    describe("signinResourceOwnerCredentials", () => {
        it("should fail on wrong credentials", async () => {
            // arrange
            vi.spyOn(subject["_client"], "processResourceOwnerPasswordCredentials").mockRejectedValue(new Error("Wrong credentials"));

            // act
            await expect(subject.signinResourceOwnerCredentials({ username: "u", password: "p" }))
                // assert
                .rejects.toThrow(Error);
        });

        it("should convert and store received response", async () => {
            // arrange
            const mockUser = {
                access_token: "access_token",
                token_type: "Bearer",
                profile: {
                    sub: "subsub",
                    iss: "ississ",
                    aud: "aud",
                    exp: 0,
                    iat: 0,
                    nickname: "Nick",
                },
                session_state: "ssss",
                expires_at: 0,
                refresh_token: "refresh_token",
                id_token: "id_token",
                scope: "openid profile email",
            };
            vi.spyOn(subject["_client"], "processResourceOwnerPasswordCredentials").mockResolvedValue(mockUser as SigninResponse);
            vi.spyOn(subject["_events"], "load").mockImplementation(() => Promise.resolve());

            // act
            const user:User = await subject.signinResourceOwnerCredentials({ username: "u", password: "p" });

            // assert
            await expect(subject.getUser()).resolves.toEqual(mockUser);
            expect(subject["_events"].load).toHaveBeenCalledWith(mockUser);
            expect(user).toEqual(mockUser);
        });
    });

    describe("signinPopup", () => {
        it("should pass navigator params to navigator", async () => {
            // arrange
            const handle = {} as PopupWindow;
            const prepareMock = vi.spyOn(subject["_popupNavigator"], "prepare")
                .mockImplementation(() => Promise.resolve(handle));
            subject["_signin"] = vi.fn();
            const navParams: SigninPopupArgs = {
                popupWindowFeatures: {
                    location: false,
                    toolbar: false,
                    height: 100,
                },
                popupWindowTarget: "popupWindowTarget",
                popupAbortOnClose: true,
            };

            // act
            await subject.signinPopup(navParams);

            // assert
            expect(prepareMock).toHaveBeenCalledWith(expect.objectContaining(navParams));
        });

        it("should pass extra args to _signinStart", async () => {
            // arrange
            const user = new User({
                access_token: "access_token",
                token_type: "token_type",
                profile: {} as UserProfile,
            });
            const handle = {} as PopupWindow;
            vi.spyOn(subject["_popupNavigator"], "prepare")
                .mockImplementation(() => Promise.resolve(handle));
            subject["_signin"] = vi.fn().mockResolvedValue(user);
            const extraArgs: SigninPopupArgs = {
                extraQueryParams: { q: "q" },
                extraTokenParams: { t: "t" },
                state: "state",
                nonce: "random_nonce",
                redirect_uri: "http://app/extra_callback",
                prompt: "login",
            };

            // act
            await subject.signinPopup(extraArgs);

            // assert
            expect(subject["_signin"]).toHaveBeenCalledWith(
                {
                    request_type: "si:p",
                    display: "popup",
                    ...extraArgs,
                },
                handle,
            );
        });

        it("should pass dpopJkt to _signin if dpop.bind_authorization_code is true", async () => {
            // arrange
            subject = new UserManager({
                authority: "http://sts/oidc",
                client_id: "client",
                redirect_uri: "http://app/cb",
                monitorSession : false,
                userStore: userStoreMock,
                metadata: {
                    authorization_endpoint: "http://sts/oidc/authorize",
                    end_session_endpoint:  "http://sts/oidc/logout",
                    token_endpoint: "http://sts/oidc/token",
                    revocation_endpoint: "http://sts/oidc/revoke",
                },
                dpop: {
                    bind_authorization_code: true,
                    store: new IndexedDbDPoPStore(),
                },
            });

            const handle = {} as PopupWindow;
            vi.spyOn(subject["_popupNavigator"], "prepare")
                .mockImplementation(() => Promise.resolve(handle));
            const generateDPoPJktSpy = vi.spyOn(subject, "generateDPoPJkt");

            const keyPair = await CryptoUtils.generateDPoPKeys();
            await subject.settings.dpop?.store?.set("client", new DPoPState(keyPair));

            const user = new User({
                access_token: "access_token",
                token_type: "token_type",
                profile: {
                    sub: "sub",
                    nickname: "Nicholas",
                } as UserProfile,
            });

            subject["_signin"] = vi.fn().mockResolvedValue(user);

            subject["_loadUser"] = vi.fn().mockResolvedValue(user);

            // act
            await subject.signinPopup({ resource: "resource" });

            // assert
            expect(generateDPoPJktSpy).toHaveBeenCalled();
            expect(subject["_signin"]).toHaveBeenCalledWith({
                request_type: "si:p",
                redirect_uri: "http://app/cb",
                dpopJkt: expect.any(String),
                resource: "resource",
                display: "popup",
            }, expect.any(Object));
        });
    });

    describe("signinPopupCallback", () => {
        it("should call navigator callback", async () => {
            // arrange
            const callbackMock = vi.spyOn(subject["_popupNavigator"], "callback").mockResolvedValue();
            const url = "http://app/cb?state=test&code=code";
            const keepOpen = true;

            // act
            await subject.signinPopupCallback(url, keepOpen);

            // assert
            expect(callbackMock).toHaveBeenCalledWith(url, { keepOpen });
        });
    });

    describe("signinSilent", () => {
        it("should pass silentRequestTimeout from settings", async () => {
            // arrange
            const user = new User({
                id_token: "id_token",
                access_token: "access_token",
                token_type: "token_type",
                profile: {} as UserProfile,
            });

            Object.assign(subject.settings, {
                silentRequestTimeoutInSeconds: 123,
                silent_redirect_uri: "http://client/silent_callback",
            });
            subject["_signin"] = vi.fn().mockResolvedValue(user);

            // act
            await subject.signinSilent();
            const [, navInstance] = vi.mocked(subject["_signin"]).mock.calls[0];

            // assert
            expect(navInstance).toHaveProperty("_timeoutInSeconds", 123);
        });

        it("should pass navigator params to navigator", async () => {
            // arrange
            const prepareMock = vi.spyOn(subject["_iframeNavigator"], "prepare");
            subject["_signin"] = vi.fn();
            const navParams: SigninSilentArgs = {
                silentRequestTimeoutInSeconds: 234,
            };

            // act
            await subject.signinSilent(navParams);

            // assert
            expect(prepareMock).toHaveBeenCalledWith(navParams);
        });

        it("should pass extra args to _signinStart", async () => {
            // arrange
            const user = new User({
                access_token: "access_token",
                token_type: "token_type",
                profile: {} as UserProfile,
            });
            vi.spyOn(subject["_popupNavigator"], "prepare");
            subject["_signin"] = vi.fn().mockResolvedValue(user);
            const extraArgs: SigninSilentArgs = {
                extraQueryParams: { q : "q" },
                extraTokenParams: { t: "t" },
                state: "state",
                nonce: "random_nonce",
                redirect_uri: "http://app/extra_callback",
            };

            // act
            await subject.signinSilent(extraArgs);

            // assert
            expect(subject["_signin"]).toHaveBeenCalledWith(
                {
                    request_type: "si:s",
                    prompt: "none",
                    id_token_hint: undefined,
                    ...extraArgs,
                },
                expect.objectContaining({
                    close: expect.any(Function),
                    navigate: expect.any(Function),
                }),
                undefined,
            );
        });

        it("should work when having no user present", async () => {
            // arrange
            const user = new User({
                access_token: "access_token",
                token_type: "token_type",
                profile: {} as UserProfile,
            });
            Object.assign(subject.settings, {
                silent_redirect_uri: "http://client/silent_callback",
            });
            subject["_signin"] = vi.fn().mockResolvedValue(user);

            // act
            await subject.signinSilent();
        });

        it("should use the refresh_token grant when a refresh token is present", async () => {
            // arrange
            const user = new User({
                access_token: "access_token",
                token_type: "token_type",
                refresh_token: "refresh_token",
                profile: {
                    sub: "sub",
                    nickname: "Nick",
                } as UserProfile,
            });

            const useRefreshTokenSpy = vi.spyOn(subject["_client"], "useRefreshToken").mockResolvedValue({
                access_token: "new_access_token",
                profile: {
                    sub: "sub",
                    nickname: "Nicholas",
                },
            } as unknown as SigninResponse);
            subject["_loadUser"] = vi.fn().mockResolvedValue(user);

            // act
            const refreshedUser = await subject.signinSilent();
            expect(refreshedUser).toHaveProperty("access_token", "new_access_token");
            expect(refreshedUser!.profile).toHaveProperty("nickname", "Nicholas");
            expect(useRefreshTokenSpy).toHaveBeenCalledWith(
                expect.objectContaining({
                    state: {
                        refresh_token: user.refresh_token,
                        session_state: null,
                        "profile": { "nickname": "Nick", "sub": "sub" },
                    },
                }),
            );
        });

        it("should use the resource from settings when a refresh token is present", async () => {
            // arrange
            const user = new User({
                access_token: "access_token",
                token_type: "token_type",
                refresh_token: "refresh_token",
                profile: {
                    sub: "sub",
                    nickname: "Nick",
                } as UserProfile,
            });

            const useRefreshTokenSpy = vi.spyOn(subject["_client"], "useRefreshToken").mockResolvedValue({
                access_token: "new_access_token",
                profile: {
                    sub: "sub",
                    nickname: "Nicholas",
                },
            } as unknown as SigninResponse);
            subject["_loadUser"] = vi.fn().mockResolvedValue(user);

            // act
            await subject.signinSilent({ resource: "resource" });
            expect(useRefreshTokenSpy).toHaveBeenCalledWith(
                expect.objectContaining({
                    state: {
                        refresh_token: user.refresh_token,
                        session_state: null,
                        "profile": { "nickname": "Nick", "sub": "sub" },
                    },
                    resource: "resource",
                }),
            );
        });

        it("should pass dpopJkt if dpop.bind_authorization_code is true", async () => {
            // arrange
            subject = new UserManager({
                authority: "http://sts/oidc",
                client_id: "client",
                redirect_uri: "http://app/cb",
                monitorSession : false,
                userStore: userStoreMock,
                metadata: {
                    authorization_endpoint: "http://sts/oidc/authorize",
                    end_session_endpoint:  "http://sts/oidc/logout",
                    token_endpoint: "http://sts/oidc/token",
                    revocation_endpoint: "http://sts/oidc/revoke",
                },
                dpop: {
                    bind_authorization_code: true,
                    store: new IndexedDbDPoPStore(),
                },
            });

            const keyPair = await CryptoUtils.generateDPoPKeys();
            await subject.settings.dpop?.store?.set("client", new DPoPState(keyPair));

            const user = new User({
                access_token: "access_token",
                token_type: "token_type",
                profile: {
                    sub: "sub",
                    nickname: "Nicholas",
                } as UserProfile,
            });

            subject["_signin"] = vi.fn().mockResolvedValue(user);

            subject["_loadUser"] = vi.fn().mockResolvedValue(user);

            const generateDPoPJktSpy = vi.spyOn(subject, "generateDPoPJkt");

            // act
            await subject.signinSilent({ resource: "resource" });

            // assert
            expect(generateDPoPJktSpy).toHaveBeenCalled();
            expect(subject["_signin"]).toHaveBeenCalledWith({
                request_type: "si:s",
                id_token_hint: undefined,
                redirect_uri: "http://app/cb",
                prompt: "none",
                dpopJkt: expect.any(String),
                resource: "resource",
            }, expect.any(Object), expect.any(String));
        });

        it("should force iframe authentication when forceIframeAuth is true, even with refresh token", async () => {
            // arrange
            const user = new User({
                access_token: "access_token",
                token_type: "token_type",
                refresh_token: "refresh_token", // refresh token is present
                profile: {
                    sub: "sub",
                    nickname: "Nick",
                } as UserProfile,
            });

            Object.assign(subject.settings, {
                silent_redirect_uri: "http://client/silent_callback",
            });

            subject["_loadUser"] = vi.fn().mockResolvedValue(user);
            subject["_signin"] = vi.fn().mockResolvedValue(user);
            const useRefreshTokenSpy = vi.spyOn(subject["_client"], "useRefreshToken");

            // act
            await subject.signinSilent({ forceIframeAuth: true });

            // assert
            // Should NOT use refresh token when forceIframeAuth is true
            expect(useRefreshTokenSpy).not.toHaveBeenCalled();
            // Should use iframe-based signin instead
            expect(subject["_signin"]).toHaveBeenCalledWith(
                expect.objectContaining({
                    request_type: "si:s",
                    prompt: "none",
                }),
                expect.any(Object),
                expect.any(String),
            );
        });

        it("should use refresh token when forceIframeAuth is false and refresh token is available", async () => {
            // arrange
            const user = new User({
                access_token: "access_token",
                token_type: "token_type",
                refresh_token: "refresh_token",
                profile: {
                    sub: "sub",
                    nickname: "Nick",
                } as UserProfile,
            });

            const useRefreshTokenSpy = vi.spyOn(subject["_client"], "useRefreshToken").mockResolvedValue({
                access_token: "new_access_token",
                profile: {
                    sub: "sub",
                    nickname: "Nicholas",
                },
            } as unknown as SigninResponse);
            subject["_loadUser"] = vi.fn().mockResolvedValue(user);
            subject["_signin"] = vi.fn();

            // act
            await subject.signinSilent({ forceIframeAuth: false });

            // assert
            // Should use refresh token when forceIframeAuth is false
            expect(useRefreshTokenSpy).toHaveBeenCalled();
            // Should NOT use iframe-based signin
            expect(subject["_signin"]).not.toHaveBeenCalled();
        });
    });

    describe("signinSilentCallback", () => {
        it("should call navigator callback", async () => {
            // arrange
            const callbackMock = vi.spyOn(subject["_iframeNavigator"], "callback");
            const url = "http://app/cb?state=test&code=code";

            // act
            await subject.signinSilentCallback(url);

            // assert
            expect(callbackMock).toHaveBeenCalledWith(url);
        });
    });

    describe("signinCallback", () => {
        it("should signin redirect callback for request type si:r", async () => {
            // arrange
            const user = new User({
                access_token: "access_token",
                token_type: "token_type",
                profile: {} as UserProfile,
            });
            const responseState = {
                state: { request_type: "si:r" } as SigninState,
                response: { } as SigninResponse,
            };
            vi.spyOn(subject["_client"], "readSigninResponseState")
                .mockImplementation(() => Promise.resolve(responseState));
            const signinRedirectCallbackMock = vi.spyOn(subject, "signinRedirectCallback")
                .mockImplementation(() => Promise.resolve(user));
            const url = "http://app/cb?state=test&code=code";

            // act
            const result = await subject.signinCallback(url);

            // assert
            expect(signinRedirectCallbackMock).toHaveBeenCalledWith(url);
            expect(result).toEqual(user);
        });

        it("should signin popup callback for request type si:p", async () => {
            // arrange
            const responseState = {
                state: { request_type: "si:p" } as SigninState,
                response: { } as SigninResponse,
            };
            vi.spyOn(subject["_client"], "readSigninResponseState")
                .mockImplementation(() => Promise.resolve(responseState));
            const signinPopupCallbackMock = vi.spyOn(subject, "signinPopupCallback").mockResolvedValue();
            const url = "http://app/cb?state=test&code=code";

            // act
            const result = await subject.signinCallback(url);

            // assert
            expect(signinPopupCallbackMock).toHaveBeenCalledWith(url);
            expect(result).toBe(undefined);
        });

        it("should signin silent callback for request type si:s", async () => {
            // arrange
            const responseState = {
                state: { request_type: "si:s" } as SigninState,
                response: { } as SigninResponse,
            };
            vi.spyOn(subject["_client"], "readSigninResponseState")
                .mockImplementation(() => Promise.resolve(responseState));
            const signinRedirectCallbackMock = vi.spyOn(subject, "signinSilentCallback").mockResolvedValue();
            const url = "http://app/cb?state=test&code=code";

            // act
            const result = await subject.signinCallback(url);

            // assert
            expect(signinRedirectCallbackMock).toHaveBeenCalledWith(url);
            expect(result).toBe(undefined);
        });

        it("should have valid request type", async () => {
            // arrange
            const responseState = {
                state: { request_type: "dummy" } as SigninState,
                response: { } as SigninResponse,
            };
            vi.spyOn(subject["_client"], "readSigninResponseState")
                .mockImplementation(() => Promise.resolve(responseState));

            // act
            await expect(subject.signinCallback())
                // assert
                .rejects.toThrow(Error);
        });
    });

    describe("signoutCallback", () => {
        it("should signout redirect callback for request type so:r", async () => {
            // arrange
            const responseState = {
                state: { request_type: "so:r" } as State,
                response: { } as SignoutResponse,
            };
            vi.spyOn(subject["_client"], "readSignoutResponseState")
                .mockImplementation(() => Promise.resolve(responseState));
            const signoutRedirectCallbackMock = vi.spyOn(subject, "signoutRedirectCallback")
                .mockImplementation(() => Promise.resolve(responseState.response));
            const url = "http://app/cb?state=test&code=code";

            // act
            await subject.signoutCallback(url);

            // assert
            expect(signoutRedirectCallbackMock).toHaveBeenCalledWith(url);
        });

        it("should signout popup callback for request type so:p", async () => {
            // arrange
            const responseState = {
                state: { request_type: "so:p" } as State,
                response: { } as SignoutResponse,
            };
            vi.spyOn(subject["_client"], "readSignoutResponseState")
                .mockImplementation(() => Promise.resolve(responseState));
            const signoutPopupCallbackMock = vi.spyOn(subject, "signoutPopupCallback")
                .mockImplementation(() => Promise.resolve());
            const url = "http://app/cb?state=test&code=code";
            const keepOpen = true;

            // act
            await subject.signoutCallback(url, keepOpen);

            // assert
            expect(signoutPopupCallbackMock).toHaveBeenCalledWith(url, keepOpen);
        });

        it("should signout silent callback for request type so:s", async () => {
            // arrange
            const responseState = {
                state: { request_type: "so:s" } as State,
                response: { } as SignoutResponse,
            };
            vi.spyOn(subject["_client"], "readSignoutResponseState")
                .mockImplementation(() => Promise.resolve(responseState));
            const signoutSilentCallbackMock = vi.spyOn(subject, "signoutSilentCallback")
                .mockImplementation(() => Promise.resolve());
            const url = "http://app/cb?state=test&code=code";

            // act
            await subject.signoutCallback(url);

            // assert
            expect(signoutSilentCallbackMock).toHaveBeenCalledWith(url);
        });

        it("should do nothing without state", async () => {
            // arrange
            const responseState = {
                state: undefined,
                response: { } as SignoutResponse,
            };
            vi.spyOn(subject["_client"], "readSignoutResponseState")
                .mockImplementation(() => Promise.resolve(responseState));

            // act & assert (no throw)
            await subject.signoutCallback();
        });

        it("should have valid request type", async () => {
            // arrange
            const responseState = {
                state: { request_type: "dummy" } as State,
                response: { } as SignoutResponse,
            };
            vi.spyOn(subject["_client"], "readSignoutResponseState")
                .mockImplementation(() => Promise.resolve(responseState));

            // act
            await expect(subject.signoutCallback())
                // assert
                .rejects.toThrow(Error);
        });
    });

    describe("signoutSilent", () => {
        it("should pass silentRequestTimeout from settings", async () => {
            // arrange
            Object.assign(subject.settings, {
                silentRequestTimeoutInSeconds: 123,
                silent_redirect_uri: "http://client/silent_callback",
            });
            subject["_signout"] = vi.fn();

            // act
            await subject.signoutSilent();
            const [, navInstance] = vi.mocked(subject["_signout"]).mock.calls[0];

            // assert
            expect(navInstance).toHaveProperty("_timeoutInSeconds", 123);
        });

        it("should pass navigator params to navigator", async () => {
            // arrange
            const prepareMock = vi.spyOn(subject["_iframeNavigator"], "prepare");
            subject["_signout"] = vi.fn();
            const navParams: SignoutSilentArgs = {
                silentRequestTimeoutInSeconds: 234,
            };

            // act
            await subject.signoutSilent(navParams);

            // assert
            expect(prepareMock).toHaveBeenCalledWith(navParams);
        });

        it("should pass extra args to _signoutStart", async () => {
            // arrange
            vi.spyOn(subject["_popupNavigator"], "prepare");
            subject["_signout"] = vi.fn();
            const extraArgs: SignoutSilentArgs = {
                extraQueryParams: { q : "q" },
                state: "state",
                post_logout_redirect_uri: "http://app/extra_callback",
                url_state: "foo",
            };

            // act
            await subject.signoutSilent(extraArgs);

            // assert
            expect(subject["_signout"]).toHaveBeenCalledWith(
                {
                    request_type: "so:s",
                    id_token_hint: undefined,
                    ...extraArgs,
                },
                expect.objectContaining({
                    close: expect.any(Function),
                    navigate: expect.any(Function),
                }),
            );
        });

        it("should pass id_token as id_token_hint when user present and setting enabled", async () => {
            // arrange
            const user = new User({
                id_token: "id_token",
                access_token: "access_token",
                token_type: "token_type",
                profile: {} as UserProfile,
            });
            subject["_loadUser"] = vi.fn().mockResolvedValue(user);
            Object.assign(subject.settings, {
                includeIdTokenInSilentSignout: true,
            });
            subject["_signout"] = vi.fn().mockResolvedValue(user);

            // act
            await subject.signoutSilent();

            // assert
            expect(subject["_signout"]).toHaveBeenCalledWith(
                expect.objectContaining({
                    id_token_hint: "id_token",
                }),
                expect.anything(),
            );
        });

        it("should not pass id_token as id_token_hint when user present but setting disabled", async () => {
            // arrange
            const user = new User({
                id_token: "id_token",
                access_token: "access_token",
                token_type: "token_type",
                profile: {} as UserProfile,
            });
            subject["_loadUser"] = vi.fn().mockResolvedValue(user);
            Object.assign(subject.settings, {
                includeIdTokenInSilentSignout: false,
            });
            subject["_signout"] = vi.fn().mockResolvedValue(user);

            // act
            await subject.signoutSilent();

            // assert
            expect(subject["_signout"]).toHaveBeenCalledWith(
                expect.objectContaining({
                    id_token_hint: undefined,
                }),
                expect.anything(),
            );
        });
    });

    describe("signoutSilentCallback", () => {
        it("should call navigator callback", async () => {
            // arrange
            const callbackMock = vi.spyOn(subject["_iframeNavigator"], "callback");
            const url = "http://app/cb?state=test&code=code";

            // act
            await subject.signoutSilentCallback(url);

            // assert
            expect(callbackMock).toHaveBeenCalledWith(url);
        });
    });

    describe("signoutRedirect", () => {
        it("must remove the user before requesting the logout", async () => {
            // arrange
            const navigateMock = vi.fn().mockReturnValue(Promise.resolve({
                url: "http://localhost:8080",
            } as NavigateResponse));
            vi.spyOn(subject["_redirectNavigator"], "prepare").mockReturnValue(Promise.resolve({
                navigate: navigateMock,
                close: () => {},
            }));
            const user = new User({
                access_token: "access_token",
                token_type: "token_type",
                profile: {} as UserProfile,
            });
            await subject.storeUser(user);

            // act
            await subject.signoutRedirect();

            // assert
            expect(navigateMock).toHaveBeenCalledTimes(1);
            const storageString = await subject.settings.userStore.get(subject["_userStoreKey"]);
            expect(storageString).toBeNull();
        });
    });

    describe("signoutPopup", () => {
        it("should pass navigator params to navigator", async () => {
            // arrange
            const handle = { } as PopupWindow;
            const prepareMock = vi.spyOn(subject["_popupNavigator"], "prepare")
                .mockImplementation(() => Promise.resolve(handle));
            subject["_signout"] = vi.fn();
            const navParams: SignoutPopupArgs = {
                popupWindowFeatures: {
                    location: false,
                    toolbar: false,
                    height: 100,
                },
                popupWindowTarget: "popupWindowTarget",
            };

            // act
            await subject.signoutPopup(navParams);

            // assert
            expect(prepareMock).toHaveBeenCalledWith(navParams);
        });

        it("should pass extra args to _signoutStart", async () => {
            // arrange
            const handle = { } as PopupWindow;
            vi.spyOn(subject["_popupNavigator"], "prepare")
                .mockImplementation(() => Promise.resolve(handle));
            subject["_signout"] = vi.fn().mockResolvedValue({} as SignoutResponse);
            const extraArgs: SignoutPopupArgs = {
                extraQueryParams: { q : "q" },
                state: "state",
                post_logout_redirect_uri: "http://app/extra_callback",
            };

            // act
            await subject.signoutPopup(extraArgs);

            // assert
            expect(subject["_signout"]).toHaveBeenCalledWith(
                {
                    request_type: "so:p",
                    ...extraArgs,
                },
                handle,
            );
        });
    });

    describe("storeUser", () => {
        it("should add user to store", async () => {
            // arrange
            const user = new User({
                access_token: "access_token",
                token_type: "token_type",
                profile: {} as UserProfile,
            });

            // act
            await subject.storeUser(user);

            // assert
            const storageString = await subject.settings.userStore.get(subject["_userStoreKey"]);
            expect(storageString).not.toBeNull();
        });

        it("should remove user from store", async () => {
            // arrange
            const user = new User({
                access_token: "access_token",
                token_type: "token_type",
                profile: {} as UserProfile,
            });
            await subject.storeUser(user);

            // act
            await subject.storeUser(null);

            // assert
            const storageString = await subject.settings.userStore.get(subject["_userStoreKey"]);
            expect(storageString).toBeNull();
        });

        it("should remove dpop keys from the dpop store if dpop enabled", async () => {
            // arrange
            subject = new UserManager({
                authority: "http://sts/oidc",
                client_id: "client",
                redirect_uri: "http://app/cb",
                monitorSession : false,
                userStore: userStoreMock,
                metadata: {
                    authorization_endpoint: "http://sts/oidc/authorize",
                    end_session_endpoint:  "http://sts/oidc/logout",
                    token_endpoint: "http://sts/oidc/token",
                    revocation_endpoint: "http://sts/oidc/revoke",
                },
                dpop: { store: new IndexedDbDPoPStore() },
            });

            const user = new User({
                access_token: "access_token",
                token_type: "token_type",
                profile: {} as UserProfile,
            });
            await subject.storeUser(user);
            const dpopKeyPair = await CryptoUtils.generateDPoPKeys();
            await subject.settings.dpop?.store.set("client", new DPoPState(dpopKeyPair));

            // act
            await subject.storeUser(null);

            // assert
            const storageString = await subject.settings.userStore.get(subject["_userStoreKey"]);
            expect(storageString).toBeNull();
            const dpopKeys = await subject.settings.dpop?.store.get("client");
            expect(dpopKeys).toBeUndefined();
        });
    });

    describe("getDPoPProof",() => {
        it("should return a DPoP proof", async () => {
            // arrange
            subject = new UserManager({
                authority: "http://sts/oidc",
                client_id: "client",
                redirect_uri: "http://app/cb",
                monitorSession : false,
                userStore: userStoreMock,
                metadata: {
                    authorization_endpoint: "http://sts/oidc/authorize",
                    end_session_endpoint:  "http://sts/oidc/logout",
                    token_endpoint: "http://sts/oidc/token",
                    revocation_endpoint: "http://sts/oidc/revoke",
                },
                dpop: {
                    bind_authorization_code: false,
                    store: new IndexedDbDPoPStore(),
                },
            });

            const user = await subject.getUser() as User;
            const keyPair = await CryptoUtils.generateDPoPKeys();
            const mockDpopStore = vi.spyOn(subject.settings.dpop!.store, "get").mockResolvedValue(new DPoPState(keyPair));

            // act
            const dpopProof = await subject.dpopProof("http://some.url", user, "POST");

            // assert
            expect(mockDpopStore).toHaveBeenCalledWith("client");
            expect(dpopProof).toBeDefined();
            expect(typeof dpopProof).toBe("string");
        });
    });

    describe("pushed authorization requests (RFC 9126) flows", () => {
        const makeUnsignedJwt = (payload: Record<string, unknown>): string => {
            const encoder = new TextEncoder();
            const headerB64 = CryptoUtils.encodeBase64Url(encoder.encode(JSON.stringify({ alg: "none", typ: "JWT" })));
            const payloadB64 = CryptoUtils.encodeBase64Url(encoder.encode(JSON.stringify(payload)));
            return `${headerB64}.${payloadB64}.sig`;
        };

        it("should complete end-to-end signinRedirect -> signinRedirectCallback with PAR, PKCE, and nonce validation", async () => {
            // arrange
            vi.mocked(fetch).mockReset();
            vi.mocked(window.location.assign).mockClear();

            const parManager = new UserManager({
                authority: "http://sts/oidc",
                client_id: "c1",
                redirect_uri: "http://app/cb",
                monitorSession: false,
                userStore: userStoreMock,
                stateStore: userStoreMock,
                usePushedAuthorizationRequests: true,
                metadata: {
                    issuer: "http://sts/oidc",
                    authorization_endpoint: "http://sts/oidc/authorize",
                    token_endpoint: "http://sts/oidc/token",
                    pushed_authorization_request_endpoint: "http://sts/oidc/par",
                },
            });

            vi.mocked(fetch).mockResolvedValueOnce({
                status: 201,
                ok: true,
                headers: new Headers({ "Content-Type": "application/json" }),
                text: () => Promise.resolve(JSON.stringify({
                    request_uri: "urn:ietf:params:oauth:request_uri:abc",
                    expires_in: 60,
                })),
            } as Response);

            // act 1: signinRedirect
            await parManager.signinRedirect({
                nonce: "pushed-nonce-1",
                extraQueryParams: { prompt_hint: "extra" },
            });

            // assert 1: front-channel redirect URL is minimal
            expect(window.location.assign).toHaveBeenCalledWith(
                "http://sts/oidc/authorize?client_id=c1&request_uri=urn%3Aietf%3Aparams%3Aoauth%3Arequest_uri%3Aabc",
            );
            const [parUrl, parInit] = vi.mocked(fetch).mock.calls[0];
            expect(parUrl).toBe("http://sts/oidc/par");
            const parBody = parInit?.body as URLSearchParams;
            const pushedState = parBody.get("state")!;
            const pushedChallenge = parBody.get("code_challenge")!;
            expect(pushedState).toBeTruthy();
            expect(pushedChallenge).toBeTruthy();
            expect(parBody.get("code_challenge_method")).toBe("S256");
            expect(parBody.get("nonce")).toBe("pushed-nonce-1");
            expect(parBody.get("prompt_hint")).toBe("extra");

            // act 2: signinRedirectCallback
            const idToken = makeUnsignedJwt({
                sub: "user-par-1",
                iss: "http://sts/oidc",
                aud: "c1",
                exp: Math.floor(Date.now() / 1000) + 3600,
                iat: Math.floor(Date.now() / 1000),
                nonce: "pushed-nonce-1",
            });
            vi.mocked(fetch).mockResolvedValueOnce({
                status: 200,
                ok: true,
                headers: new Headers({ "Content-Type": "application/json" }),
                text: () => Promise.resolve(JSON.stringify({
                    access_token: "at-par-1",
                    token_type: "Bearer",
                    expires_in: 3600,
                    id_token: idToken,
                })),
            } as Response);

            const user = await parManager.signinRedirectCallback(`http://app/cb?code=xyz&state=${pushedState}`);

            // assert 2: token exchange received matching PKCE code_verifier and validated pushed nonce
            expect(user.profile.sub).toBe("user-par-1");
            const [tokenUrl, tokenInit] = vi.mocked(fetch).mock.calls[1];
            expect(tokenUrl).toBe("http://sts/oidc/token");
            const tokenBody = tokenInit?.body as URLSearchParams;
            expect(tokenBody.get("code")).toBe("xyz");
            const verifier = tokenBody.get("code_verifier")!;
            await expect(CryptoUtils.generateCodeChallenge(verifier)).resolves.toBe(pushedChallenge);
        });

        it("should prepare PopupWindow before PAR POST and call handle.close() if PAR POST fails", async () => {
            // arrange
            vi.mocked(fetch).mockReset();
            const callOrder: string[] = [];
            const parManager = new UserManager({
                authority: "http://sts/oidc",
                client_id: "c1",
                redirect_uri: "http://app/cb",
                popup_redirect_uri: "http://app/popup-cb",
                monitorSession: false,
                userStore: userStoreMock,
                stateStore: userStoreMock,
                usePushedAuthorizationRequests: true,
                metadata: {
                    authorization_endpoint: "http://sts/oidc/authorize",
                    token_endpoint: "http://sts/oidc/token",
                    pushed_authorization_request_endpoint: "http://sts/oidc/par",
                },
            });

            const closeMock = vi.fn(() => {
                callOrder.push("close");
            });
            const navigateMock = vi.fn();
            vi.spyOn(parManager["_popupNavigator"], "prepare").mockImplementation(async () => {
                callOrder.push("prepare");
                return {
                    navigate: navigateMock,
                    close: closeMock,
                } as unknown as PopupWindow;
            });

            vi.mocked(fetch).mockImplementationOnce(async () => {
                callOrder.push("par_fetch");
                return {
                    status: 400,
                    statusText: "Bad Request",
                    ok: false,
                    headers: new Headers({ "Content-Type": "application/json" }),
                    text: () => Promise.resolve(JSON.stringify({ error: "invalid_request" })),
                } as Response;
            });

            // act & assert: failure path closes popup handle
            await expect(parManager.signinPopup()).rejects.toThrow();
            expect(callOrder).toEqual(["prepare", "par_fetch", "close"]);
            expect(navigateMock).not.toHaveBeenCalled();

            // Success path navigates popup to minimal PAR URL
            const closeMock2 = vi.fn();
            const navigateMock2 = vi.fn().mockImplementation(async (params: { url: string; state: string }) => {
                expect(params.url).toBe("http://sts/oidc/authorize?client_id=c1&request_uri=urn%3Areq%3Apopup");
                return { url: `http://app/popup-cb?code=pcode&state=${params.state}` };
            });
            vi.spyOn(parManager["_popupNavigator"], "prepare").mockResolvedValueOnce({
                navigate: navigateMock2,
                close: closeMock2,
            } as unknown as PopupWindow);
            vi.spyOn(parManager["_client"], "processSigninResponse").mockResolvedValueOnce({
                access_token: "at",
                token_type: "Bearer",
                profile: { sub: "popup-user" },
            } as unknown as SigninResponse);
            vi.mocked(fetch).mockResolvedValueOnce({
                status: 201,
                ok: true,
                headers: new Headers({ "Content-Type": "application/json" }),
                text: () => Promise.resolve(JSON.stringify({
                    request_uri: "urn:req:popup",
                    expires_in: 60,
                })),
            } as Response);

            const popupUser = await parManager.signinPopup();
            expect(popupUser.profile.sub).toBe("popup-user");
            expect(navigateMock2).toHaveBeenCalledTimes(1);
            expect(closeMock2).not.toHaveBeenCalled();
        });

        it("should push prompt=none and silent_redirect_uri in signinSilent & querySessionStatus and close iframe handle on PAR failure", async () => {
            // arrange
            vi.mocked(fetch).mockReset();
            const parManager = new UserManager({
                authority: "http://sts/oidc",
                client_id: "c1",
                redirect_uri: "http://app/cb",
                silent_redirect_uri: "http://app/silent-cb",
                monitorSession: false,
                userStore: userStoreMock,
                stateStore: userStoreMock,
                usePushedAuthorizationRequests: true,
                metadata: {
                    authorization_endpoint: "http://sts/oidc/authorize",
                    token_endpoint: "http://sts/oidc/token",
                    pushed_authorization_request_endpoint: "http://sts/oidc/par",
                },
            });

            // 1. signinSilent PAR success
            const silentClose = vi.fn();
            const silentNavigate = vi.fn().mockImplementation(async (params: { url: string; state: string }) => {
                expect(params.url).toBe("http://sts/oidc/authorize?client_id=c1&request_uri=urn%3Areq%3Asilent");
                return { url: `http://app/silent-cb?code=scode&state=${params.state}` };
            });
            vi.spyOn(parManager["_iframeNavigator"], "prepare").mockResolvedValueOnce({
                navigate: silentNavigate,
                close: silentClose,
            });
            vi.spyOn(parManager["_client"], "processSigninResponse").mockResolvedValueOnce({
                access_token: "at-s",
                token_type: "Bearer",
                profile: { sub: "silent-user" },
            } as unknown as SigninResponse);
            vi.mocked(fetch).mockResolvedValueOnce({
                status: 201,
                ok: true,
                headers: new Headers({ "Content-Type": "application/json" }),
                text: () => Promise.resolve(JSON.stringify({
                    request_uri: "urn:req:silent",
                    expires_in: 60,
                })),
            } as Response);

            await parManager.signinSilent();
            const silentParBody = vi.mocked(fetch).mock.calls[0][1]?.body as URLSearchParams;
            expect(silentParBody.get("prompt")).toBe("none");
            expect(silentParBody.get("redirect_uri")).toBe("http://app/silent-cb");
            expect(silentClose).not.toHaveBeenCalled();

            // 2. signinSilent PAR failure -> closes iframe handle
            const silentFailClose = vi.fn();
            vi.spyOn(parManager["_iframeNavigator"], "prepare").mockResolvedValueOnce({
                navigate: vi.fn(),
                close: silentFailClose,
            });
            vi.mocked(fetch).mockRejectedValueOnce(new TypeError("Failed to fetch"));
            await expect(parManager.signinSilent()).rejects.toThrow("Failed to fetch");
            expect(silentFailClose).toHaveBeenCalledTimes(1);

            // 3. querySessionStatus PAR failure -> closes iframe handle
            const queryFailClose = vi.fn();
            vi.spyOn(parManager["_iframeNavigator"], "prepare").mockResolvedValueOnce({
                navigate: vi.fn(),
                close: queryFailClose,
            });
            vi.mocked(fetch).mockRejectedValueOnce(new TypeError("PAR CORS failure"));
            await expect(parManager.querySessionStatus()).rejects.toThrow("PAR CORS failure");
            expect(queryFailClose).toHaveBeenCalledTimes(1);
        });

        it("should use identical DPoP key across dpop_jkt, PAR DPoP header, and token exchange DPoP header", async () => {
            // arrange
            vi.mocked(fetch).mockReset();
            const dpopStore = new IndexedDbDPoPStore();
            const parManager = new UserManager({
                authority: "http://sts/oidc",
                client_id: "dpop_c1",
                redirect_uri: "http://app/cb",
                monitorSession: false,
                userStore: userStoreMock,
                stateStore: userStoreMock,
                usePushedAuthorizationRequests: true,
                dpop: {
                    bind_authorization_code: true,
                    store: dpopStore,
                },
                metadata: {
                    issuer: "http://sts/oidc",
                    authorization_endpoint: "http://sts/oidc/authorize",
                    token_endpoint: "http://sts/oidc/token",
                    pushed_authorization_request_endpoint: "http://sts/oidc/par",
                },
            });

            const decodeJwtHeaderJwk = (jwt: string): JsonWebKey => {
                const headerSegment = jwt.split(".")[0].replace(/-/g, "+").replace(/_/g, "/");
                const parsed = JSON.parse(atob(headerSegment)) as { jwk: JsonWebKey };
                return parsed.jwk;
            };

            vi.mocked(fetch).mockResolvedValueOnce({
                status: 201,
                ok: true,
                headers: new Headers({ "Content-Type": "application/json" }),
                text: () => Promise.resolve(JSON.stringify({
                    request_uri: "urn:ietf:params:oauth:request_uri:dpop-e2e",
                    expires_in: 60,
                })),
            } as Response);

            // act 1: signinRedirect
            await parManager.signinRedirect();
            const [, parInit] = vi.mocked(fetch).mock.calls[0];
            const parBody = parInit?.body as URLSearchParams;
            const pushedState = parBody.get("state")!;
            const pushedDpopJkt = parBody.get("dpop_jkt")!;
            const parHeaders = parInit?.headers as Record<string, string>;
            const parDpopJwk = decodeJwtHeaderJwk(parHeaders["DPoP"]);

            // act 2: signinRedirectCallback
            const idToken = makeUnsignedJwt({
                sub: "dpop-user-1",
                iss: "http://sts/oidc",
                aud: "dpop_c1",
                exp: Math.floor(Date.now() / 1000) + 3600,
                iat: Math.floor(Date.now() / 1000),
            });
            vi.mocked(fetch).mockResolvedValueOnce({
                status: 200,
                ok: true,
                headers: new Headers({ "Content-Type": "application/json" }),
                text: () => Promise.resolve(JSON.stringify({
                    access_token: "dpop-at-1",
                    token_type: "DPoP",
                    expires_in: 3600,
                    id_token: idToken,
                })),
            } as Response);

            await parManager.signinRedirectCallback(`http://app/cb?code=dcode&state=${pushedState}`);
            const [, tokenInit] = vi.mocked(fetch).mock.calls[1];
            const tokenHeaders = tokenInit?.headers as Record<string, string>;
            const tokenDpopJwk = decodeJwtHeaderJwk(tokenHeaders["DPoP"]);

            // assert: all 3 thumbprints match the single DPoP key pair
            const parThumbprint = await CryptoUtils.customCalculateJwkThumbprint(parDpopJwk);
            const tokenThumbprint = await CryptoUtils.customCalculateJwkThumbprint(tokenDpopJwk);
            expect(pushedDpopJkt).toBeTruthy();
            expect(parThumbprint).toBe(pushedDpopJkt);
            expect(tokenThumbprint).toBe(pushedDpopJkt);
        });
    });
});
