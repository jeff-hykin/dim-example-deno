// Types for rpc.js
export declare const EXCEPTION_ENCODING: "dimos/rpc-exception"
/** A decoded message's Python class ("module:qualname"); a result passed back into a call stays that class. */
export declare const MSG_REF: unique symbol
export type RpcErrorCode = "exception" | "no_answer" | "bad_reply"
export declare class DimRpcError extends Error {
    constructor(code: RpcErrorCode, message: string, details?: Partial<DimRpcError>)
    readonly code: RpcErrorCode
    /** the method called */
    readonly method?: string
    /** the remote exception's class ("ValueError"), for code "exception" */
    readonly typeName?: string
    readonly typeModule?: string
    readonly args?: unknown[]
    /** the remote traceback, formatted */
    readonly traceback?: string
}
export interface RpcMsg {
    readonly type: string
    readonly value: unknown
}
export interface NdArray {
    readonly data: ArrayBufferView
    readonly shape: number[]
}
export interface CallOptions {
    /** keyword arguments (added to an `args` object) */
    kwargs?: Record<string, unknown>
    /** default 30000; the gateway caps it at 60000 */
    timeoutMs?: number
}
/** `{ instance, method, key }` of "<instance id>.<method>" (key: `dimos/rpc/<instance id>/<method>`) */
export declare function rpcName(name: string): { instance: string; method: string; key: string }
/** `dimos.msgs.<pkg>.<Type>:<Type>` for "<pkg>.<Type>" */
export declare function msgRef(type: string): string
export declare function msgTypeOfRef(ref: string): string
/** a message argument: `value` sent as dimos message type `type` ("<pkg>.<Type>") */
export declare function rpcMsg(type: string, value: unknown, ref?: string): RpcMsg
/** a NumPy array argument with a shape (`data` holds every element, row-major) */
export declare function ndarray(data: ArrayBufferView, shape: number[]): NdArray
/** `[args, kwargs]` with plain objects given to message-typed parameters (from get_rpc_signatures) made messages */
export declare function convertBySignature(
    params: { name: string; kind?: string; annotation?: string | null }[],
    args: unknown[],
    kwargs: Record<string, unknown>,
    isMsgType: (type: string) => boolean,
): [unknown[], Record<string, unknown>]
export declare function encodeCbor(value: unknown, encodeMsg: (type: string, value: unknown) => Uint8Array): Uint8Array
export declare function decodeCbor(
    bytes: Uint8Array,
    decodeMsg: (type: string, bytes: Uint8Array, ref: string) => unknown,
): unknown
export declare function callRpc(
    client: unknown,
    name: string,
    args: unknown[] | Record<string, unknown> | undefined,
    options: CallOptions & {
        encodeMsg: (type: string, value: unknown) => Uint8Array
        decodeMsg: (type: string, bytes: Uint8Array, ref: string) => unknown
        params?: { name: string; kind?: string; annotation?: string | null }[]
        isMsgType?: (type: string) => boolean
    },
): Promise<unknown>
