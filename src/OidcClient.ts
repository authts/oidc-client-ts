// Copyright (c) Brock Allen & Dominick Baier. All rights reserved.
// Licensed under the Apache License, Version 2.0. See LICENSE in the project root for license information.

import { CryptoUtils, Logger, UrlUtils } from "./utils";
import { ErrorResponse } from "./errors";
import { type ExtraHeader, type OidcClientSettings, OidcClientSettingsStore } from "./OidcClientSettings";
import { ResponseValidator } from "./ResponseValidator";
import { MetadataService } from "./MetadataService";
import type { RefreshState } from "./RefreshState";
import { SigninRequest, type SigninRequestCreateArgs, prepareSigninRequest, createPushedSigninRequest } from "./SigninRequest";
import { SigninResponse } from "./SigninResponse";
import { SignoutRequest, type SignoutRequestArgs } from "./SignoutRequest";
import { SignoutResponse } from "./SignoutResponse";
import { SigninState } from "./SigninState";
import { State } from "./State";
import { TokenClient, type PushedAuthorizationResponse } from "./TokenClient";
import { ClaimsService } from "./ClaimsService";
import { DPoPState, type DPoPStore } from "./DPoPStore";
import { ErrorDPoPNonce } from "./errors/ErrorDPoPNonce";

/**
 * @public
 */
export interface CreateSigninRequestArgs
    extends Omit<SigninRequestCreateArgs, "url" | "authority" | "client_id" | "redirect_uri" | "response_type" | "scope" | "state_data"> {
    redirect_uri?: string;
    response_type?: string;
    scope?: string;
    dpopJkt?: string;

    /** custom "state", which can be used by a caller to have "data" round tripped */
    state?: unknown;
}

/**
 * @public
 */
export interface UseRefreshTokenArgs {
    redirect_uri?: string;
    resource?: string | string[];
    extraTokenParams?: Record<string, unknown>;
    timeoutInSeconds?: number;

    state: RefreshState;

    extraHeaders?: Record<string, ExtraHeader>;
}

/**
 * @public
 */
export type CreateSignoutRequestArgs = Omit<SignoutRequestArgs, "url" | "state_data"> & {
    /** custom "state", which can be used by a caller to have "data" round tripped */
    state?: unknown;
};

/**
 * @public
 */
export type ProcessResourceOwnerPasswordCredentialsArgs = {
    username: string;
    password: string;
    skipUserInfo?: boolean;
    extraTokenParams?: Record<string, unknown>;
};

/**
 * Provides the raw OIDC/OAuth2 protocol support for the authorization endpoint and the end session endpoint in the
 * authorization server. It provides a bare-bones protocol implementation and is used by the UserManager class.
 * Only use this class if you simply want protocol support without the additional management features of the
 * UserManager class.
 *
 * @public
 */
export class OidcClient {
    public readonly settings: OidcClientSettingsStore;
    protected readonly _logger = new Logger("OidcClient");

    public readonly metadataService: MetadataService;
    protected readonly _claimsService: ClaimsService;
    protected readonly _validator: ResponseValidator;
    protected readonly _tokenClient: TokenClient;

    public constructor(settings: OidcClientSettings);
    public constructor(settings: OidcClientSettingsStore, metadataService: MetadataService);
    public constructor(settings: OidcClientSettings | OidcClientSettingsStore, metadataService?: MetadataService) {
        this.settings = settings instanceof OidcClientSettingsStore ? settings : new OidcClientSettingsStore(settings);

        this.metadataService = metadataService ?? new MetadataService(this.settings);
        this._claimsService = new ClaimsService(this.settings);
        this._validator = new ResponseValidator(this.settings, this.metadataService, this._claimsService);
        this._tokenClient = new TokenClient(this.settings, this.metadataService);
    }

    public async createSigninRequest({
        state,
        request,
        request_uri,
        request_type,
        id_token_hint,
        login_hint,
        skipUserInfo,
        nonce,
        url_state,
        response_type = this.settings.response_type,
        scope = this.settings.scope,
        redirect_uri = this.settings.redirect_uri,
        prompt = this.settings.prompt,
        display = this.settings.display,
        max_age = this.settings.max_age,
        ui_locales = this.settings.ui_locales,
        acr_values = this.settings.acr_values,
        resource = this.settings.resource,
        response_mode = this.settings.response_mode,
        extraQueryParams = this.settings.extraQueryParams,
        extraTokenParams = this.settings.extraTokenParams,
        dpopJkt,
        omitScopeWhenRequesting = this.settings.omitScopeWhenRequesting,
    }: CreateSigninRequestArgs): Promise<SigninRequest> {
        const logger = this._logger.create("createSigninRequest");

        if (response_type !== "code") {
            throw new Error("Only the Authorization Code flow (with PKCE) is supported");
        }

        const url = await this.metadataService.getAuthorizationEndpoint();
        logger.debug("Received authorization endpoint", url);

        let shouldUsePar = false;
        if (!request_uri) {
            const requirePar = await this._resolveRequirePar();
            if (this.settings.usePushedAuthorizationRequests === false) {
                if (requirePar) {
                    logger.throw(new Error("Authorization server requires pushed authorization requests, while usePushedAuthorizationRequests is set to false"));
                }
            } else if (this.settings.usePushedAuthorizationRequests === true || requirePar) {
                shouldUsePar = true;
            }
        }

        let signinRequest: SigninRequest;
        if (shouldUsePar) {
            if (extraQueryParams && Object.prototype.hasOwnProperty.call(extraQueryParams, "request_uri") && extraQueryParams.request_uri != null) {
                logger.throw(new Error("request_uri must not be included in extraQueryParams when using pushed authorization requests"));
            }

            const parEndpoint = await this.metadataService.getPushedAuthorizationRequestEndpoint();
            if (!parEndpoint) {
                logger.throw(new Error("No pushed_authorization_request_endpoint configured on metadata"));
                // eslint-disable-next-line @typescript-eslint/only-throw-error
                throw null; // https://github.com/microsoft/TypeScript/issues/46972
            }

            let effectiveDpopJkt = dpopJkt;
            let extraHeaders: Record<string, ExtraHeader> | undefined;
            let onDpopNonce: ((dpopNonce: string) => Promise<void>) | undefined;
            const htu = this._stripUrlQueryAndFragment(parEndpoint);

            if (this.settings.dpop && this.settings.dpop.store) {
                const dpopStore = this.settings.dpop.store;
                if (!effectiveDpopJkt && this.settings.dpop.bind_authorization_code) {
                    const dpopState = await this._getOrCreateDpopState(dpopStore);
                    effectiveDpopJkt = await CryptoUtils.generateDPoPJkt(dpopState.keys);
                }
                const dpopProof = await this._getDpopProofForUrl(dpopStore, htu);
                extraHeaders = { DPoP: dpopProof };
                onDpopNonce = async (dpopNonce: string) => {
                    await this._getOrCreateDpopState(dpopStore, dpopNonce);
                };
            }

            const { state: preparedState, params } = await prepareSigninRequest({
                url,
                authority: this.settings.authority,
                client_id: this.settings.client_id,
                redirect_uri,
                response_type,
                scope,
                state_data: state,
                url_state,
                prompt, display, max_age, ui_locales, id_token_hint, login_hint, acr_values,
                dpopJkt: effectiveDpopJkt,
                resource, request, extraQueryParams, extraTokenParams, request_type, response_mode,
                client_secret: this.settings.client_secret,
                skipUserInfo,
                nonce,
                disablePKCE: this.settings.disablePKCE,
                omitScopeWhenRequesting,
            });

            let parResponse: PushedAuthorizationResponse;
            const hasDpopStore = Boolean(this.settings.dpop && this.settings.dpop.store);
            try {
                parResponse = await this._tokenClient.pushAuthorizationRequest(params, {
                    extraHeaders,
                    onDpopNonce,
                    handleDpopNonce: hasDpopStore,
                });
            } catch (err) {
                if (err instanceof ErrorDPoPNonce) {
                    const errJson = this._tryParseOAuthError(err.message);
                    if (!this.settings.dpop || !this.settings.dpop.store) {
                        if (errJson) {
                            throw new ErrorResponse(errJson, params);
                        }
                        throw new Error(err.message);
                    }
                    const dpopStore = this.settings.dpop.store;
                    if (errJson && errJson.error !== "use_dpop_nonce") {
                        await this._getOrCreateDpopState(dpopStore, err.nonce);
                        throw new ErrorResponse(errJson, params);
                    }
                    extraHeaders = {
                        ...extraHeaders,
                        DPoP: await this._getDpopProofForUrl(dpopStore, htu, err.nonce),
                    };
                    try {
                        parResponse = await this._tokenClient.pushAuthorizationRequest(params, {
                            extraHeaders,
                            onDpopNonce,
                            handleDpopNonce: true,
                        });
                    } catch (retryErr) {
                        if (retryErr instanceof ErrorDPoPNonce) {
                            await this._getOrCreateDpopState(dpopStore, retryErr.nonce);
                            const retryJson = this._tryParseOAuthError(retryErr.message);
                            if (retryJson) {
                                throw new ErrorResponse(retryJson, params);
                            }
                            throw new Error(retryErr.message);
                        }
                        throw retryErr;
                    }
                } else {
                    throw err;
                }
            }

            signinRequest = createPushedSigninRequest({
                url,
                client_id: this.settings.client_id,
                request_uri: parResponse.request_uri,
                state: preparedState,
            });
        } else {
            signinRequest = await SigninRequest.create({
                url,
                authority: this.settings.authority,
                client_id: this.settings.client_id,
                redirect_uri,
                response_type,
                scope,
                state_data: state,
                url_state,
                prompt, display, max_age, ui_locales, id_token_hint, login_hint, acr_values, dpopJkt,
                resource, request, request_uri, extraQueryParams, extraTokenParams, request_type, response_mode,
                client_secret: this.settings.client_secret,
                skipUserInfo,
                nonce,
                disablePKCE: this.settings.disablePKCE,
                omitScopeWhenRequesting,
            });
        }

        // house cleaning
        await this.clearStaleState();

        const signinState = signinRequest.state;
        await this.settings.stateStore.set(signinState.id, signinState.toStorageString());
        return signinRequest;
    }

    public async readSigninResponseState(url: string, removeState = false): Promise<{ state: SigninState; response: SigninResponse }> {
        const logger = this._logger.create("readSigninResponseState");

        const response = new SigninResponse(UrlUtils.readParams(url, this.settings.response_mode));
        if (!response.state) {
            logger.throw(new Error("No state in response"));
            // need to throw within this function's body for type narrowing to work
            // eslint-disable-next-line @typescript-eslint/only-throw-error
            throw null; // https://github.com/microsoft/TypeScript/issues/46972
        }

        const storedStateString = await this.settings.stateStore[removeState ? "remove" : "get"](response.state);
        if (!storedStateString) {
            logger.throw(new Error("No matching state found in storage"));
            // eslint-disable-next-line @typescript-eslint/only-throw-error
            throw null; // https://github.com/microsoft/TypeScript/issues/46972
        }

        const state = await SigninState.fromStorageString(storedStateString);
        return { state, response };
    }

    public async processSigninResponse(url: string, extraHeaders?: Record<string, ExtraHeader>, removeState = true): Promise<SigninResponse> {
        const logger = this._logger.create("processSigninResponse");

        const { state, response } = await this.readSigninResponseState(url, removeState);
        logger.debug("received state from storage; validating response");

        if (this.settings.dpop && this.settings.dpop.store) {
            const dpopProof = await this.getDpopProof(this.settings.dpop.store);
            extraHeaders = { ...extraHeaders, "DPoP": dpopProof };
        }

        /**
         * The DPoP spec describes a method for Authorization Servers to supply a nonce value
         * in order to limit the lifetime of a given DPoP proof.
         * See https://datatracker.ietf.org/doc/html/rfc9449#name-authorization-server-provid
         * This involves the AS returning a 400 bad request with a DPoP-Nonce header containing
         * the nonce value. The client must then retry the request with a recomputed DPoP proof
         * containing the supplied nonce value.
         */
        try {
            await this._validator.validateSigninResponse(response, state, extraHeaders);
        }
        catch (err) {
            if (err instanceof ErrorDPoPNonce && this.settings.dpop) {
                const dpopProof = await this.getDpopProof(this.settings.dpop.store, err.nonce);
                extraHeaders!["DPoP"] = dpopProof;
                await this._validator.validateSigninResponse(response, state, extraHeaders);
            } else {
                throw err;
            }
        }

        return response;
    }

    async getDpopProof(dpopStore: DPoPStore, nonce?: string): Promise<string> {
        return await this._getDpopProofForUrl(
            dpopStore,
            await this.metadataService.getTokenEndpoint(false),
            nonce,
        );
    }

    private async _getOrCreateDpopState(dpopStore: DPoPStore, nonce?: string): Promise<DPoPState> {
        let dpopState: DPoPState;

        if (!(await dpopStore.getAllKeys()).includes(this.settings.client_id)) {
            const keyPair = await CryptoUtils.generateDPoPKeys();
            dpopState = new DPoPState(keyPair, nonce);
            await dpopStore.set(this.settings.client_id, dpopState);
        } else {
            dpopState = await dpopStore.get(this.settings.client_id);

            // if the server supplied nonce has changed since the last request, update the nonce
            if (dpopState.nonce !== nonce && nonce) {
                dpopState.nonce = nonce;
                await dpopStore.set(this.settings.client_id, dpopState);
            }
        }

        return dpopState;
    }

    private async _getDpopProofForUrl(dpopStore: DPoPStore, url: string, nonce?: string): Promise<string> {
        const dpopState = await this._getOrCreateDpopState(dpopStore, nonce);

        return await CryptoUtils.generateDPoPProof({
            url,
            httpMethod: "POST",
            keyPair: dpopState.keys,
            nonce: dpopState.nonce,
        });
    }

    private async _resolveRequirePar(): Promise<boolean> {
        if (
            this.metadataService["_metadata"] !== null ||
            !Object.prototype.hasOwnProperty.call(this.metadataService, "getAuthorizationEndpoint") ||
            Object.prototype.hasOwnProperty.call(this.metadataService, "getRequirePushedAuthorizationRequests") ||
            Object.prototype.hasOwnProperty.call(this.metadataService, "getMetadata") ||
            Object.getPrototypeOf(this.metadataService) !== MetadataService.prototype
        ) {
            return await this.metadataService.getRequirePushedAuthorizationRequests();
        }
        return false;
    }

    private _stripUrlQueryAndFragment(endpointUrl: string): string {
        try {
            const parsedUrl = new URL(endpointUrl);
            parsedUrl.search = "";
            parsedUrl.hash = "";
            return parsedUrl.href;
        } catch {
            return endpointUrl.split(/[?#]/)[0];
        }
    }

    private _tryParseOAuthError(message: string): { error: string; error_description?: string; error_uri?: string } | null {
        try {
            const parsed: unknown = JSON.parse(message);
            if (parsed && typeof parsed === "object" && "error" in parsed && typeof parsed.error === "string" && parsed.error) {
                const record = parsed as Record<string, unknown>;
                return {
                    error: parsed.error,
                    error_description: typeof record.error_description === "string" ? record.error_description : undefined,
                    error_uri: typeof record.error_uri === "string" ? record.error_uri : undefined,
                };
            }
        } catch {
            // ignore non-JSON error messages
        }
        return null;
    }

    public async processResourceOwnerPasswordCredentials({
        username,
        password,
        skipUserInfo = false,
        extraTokenParams = {},
    }: ProcessResourceOwnerPasswordCredentialsArgs): Promise<SigninResponse> {
        const tokenResponse: Record<string, unknown> = await this._tokenClient.exchangeCredentials({ username, password, ...extraTokenParams });
        const signinResponse: SigninResponse = new SigninResponse(new URLSearchParams());
        Object.assign(signinResponse, tokenResponse);
        await this._validator.validateCredentialsResponse(signinResponse, skipUserInfo);
        return signinResponse;
    }

    public async useRefreshToken({
        state,
        redirect_uri,
        resource,
        timeoutInSeconds,
        extraHeaders,
        extraTokenParams,
    }: UseRefreshTokenArgs): Promise<SigninResponse> {
        const logger = this._logger.create("useRefreshToken");

        // https://github.com/authts/oidc-client-ts/issues/695
        // In some cases (e.g. AzureAD), not all granted scopes are allowed on token refresh requests.
        // Therefore, we filter all granted scopes by a list of allowable scopes.
        let scope;
        if (this.settings.refreshTokenAllowedScope === undefined) {
            scope = state.scope;
        } else {
            const allowableScopes = this.settings.refreshTokenAllowedScope.split(" ");
            const providedScopes = state.scope?.split(" ") || [];

            scope = providedScopes.filter(s => allowableScopes.includes(s)).join(" ");
        }

        if (this.settings.dpop && this.settings.dpop.store) {
            const dpopProof = await this.getDpopProof(this.settings.dpop.store);
            extraHeaders = { ...extraHeaders, "DPoP": dpopProof };
        }

        /**
         * The DPoP spec describes a method for Authorization Servers to supply a nonce value
         * in order to limit the lifetime of a given DPoP proof.
         * See https://datatracker.ietf.org/doc/html/rfc9449#name-authorization-server-provid
         * This involves the AS returning a 400 bad request with a DPoP-Nonce header containing
         * the nonce value. The client must then retry the request with a recomputed DPoP proof
         * containing the supplied nonce value.
         */
        let result;
        try {
            result = await this._tokenClient.exchangeRefreshToken({
                refresh_token: state.refresh_token,
                // provide the (possible filtered) scope list
                scope,
                redirect_uri,
                resource,
                timeoutInSeconds,
                extraHeaders,
                ...extraTokenParams,
            });
        } catch (err) {
            if (err instanceof ErrorDPoPNonce && this.settings.dpop) {
                extraHeaders!["DPoP"] = await this.getDpopProof(this.settings.dpop.store, err.nonce);
                result = await this._tokenClient.exchangeRefreshToken({
                    refresh_token: state.refresh_token,
                    // provide the (possible filtered) scope list
                    scope,
                    redirect_uri,
                    resource,
                    timeoutInSeconds,
                    extraHeaders,
                    ...extraTokenParams,
                });
            } else {
                throw err;
            }
        }

        const response = new SigninResponse(new URLSearchParams());
        Object.assign(response, result);
        logger.debug("validating response", response);
        await this._validator.validateRefreshResponse(response, {
            ...state,
            // override the scope in the state handed over to the validator
            // so it can set the granted scope to the requested scope in case none is included in the response
            scope,
        });
        return response;
    }

    public async createSignoutRequest({
        state,
        id_token_hint,
        client_id,
        request_type,
        url_state,
        post_logout_redirect_uri = this.settings.post_logout_redirect_uri,
        extraQueryParams = this.settings.extraQueryParams,
    }: CreateSignoutRequestArgs = {}): Promise<SignoutRequest> {
        const logger = this._logger.create("createSignoutRequest");

        const url = await this.metadataService.getEndSessionEndpoint();
        if (!url) {
            logger.throw(new Error("No end session endpoint"));
            // eslint-disable-next-line @typescript-eslint/only-throw-error
            throw null; // https://github.com/microsoft/TypeScript/issues/46972
        }

        logger.debug("Received end session endpoint", url);

        // specify the client identifier when post_logout_redirect_uri is used but id_token_hint is not
        if (!client_id && post_logout_redirect_uri && !id_token_hint) {
            client_id = this.settings.client_id;
        }

        const request = new SignoutRequest({
            url,
            id_token_hint,
            client_id,
            post_logout_redirect_uri,
            state_data: state,
            extraQueryParams,
            request_type,
            url_state,
        });

        // house cleaning
        await this.clearStaleState();

        const signoutState = request.state;
        if (signoutState) {
            logger.debug("Signout request has state to persist");
            await this.settings.stateStore.set(signoutState.id, signoutState.toStorageString());
        }

        return request;
    }

    public async readSignoutResponseState(url: string, removeState = false): Promise<{ state: State | undefined; response: SignoutResponse }> {
        const logger = this._logger.create("readSignoutResponseState");

        const response = new SignoutResponse(UrlUtils.readParams(url, this.settings.response_mode));
        if (!response.state) {
            logger.debug("No state in response");

            if (response.error) {
                logger.warn("Response was error:", response.error);
                throw new ErrorResponse(response);
            }

            return { state: undefined, response };
        }

        const storedStateString = await this.settings.stateStore[removeState ? "remove" : "get"](response.state);
        if (!storedStateString) {
            logger.throw(new Error("No matching state found in storage"));
            // eslint-disable-next-line @typescript-eslint/only-throw-error
            throw null; // https://github.com/microsoft/TypeScript/issues/46972
        }

        const state = await State.fromStorageString(storedStateString);
        return { state, response };
    }

    public async processSignoutResponse(url: string): Promise<SignoutResponse> {
        const logger = this._logger.create("processSignoutResponse");

        const { state, response } = await this.readSignoutResponseState(url, true);
        if (state) {
            logger.debug("Received state from storage; validating response");
            this._validator.validateSignoutResponse(response, state);
        } else {
            logger.debug("No state from storage; skipping response validation");
        }

        return response;
    }

    public clearStaleState(): Promise<void> {
        this._logger.create("clearStaleState");
        return State.clearStaleState(this.settings.stateStore, this.settings.staleStateAgeInSeconds);
    }

    public async revokeToken(token: string, type?: "access_token" | "refresh_token"): Promise<void> {
        this._logger.create("revokeToken");
        return await this._tokenClient.revoke({
            token,
            token_type_hint: type,
        });
    }
}
