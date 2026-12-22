/**
 * An unsuccessful HTTP response from a JSON GET request.
 *
 * Read `response.status` and `response.headers` rather than the message: a non-JSON reply keeps
 * the older "Invalid response Content-Type" message. The response cannot pass through
 * `structuredClone` or `postMessage`.
 *
 * With a cross-origin authority, browsers expose only the CORS-safelisted response headers to
 * scripts, unless the server lists others in `Access-Control-Expose-Headers`. `Retry-After` is not
 * safelisted, so `response.headers.get("Retry-After")` returns `null` unless the identity provider
 * or gateway exposes it. `response.status` stays readable.
 * @public
 */
export class ErrorHttpResponse extends Error {
    /** Marker to detect class: "ErrorHttpResponse" */
    public readonly name: string = "ErrorHttpResponse";

    public constructor(
        message: string,
        /** The failed response. Its body may already have been read. */
        public readonly response: Response,
    ) {
        super(message);
    }
}
