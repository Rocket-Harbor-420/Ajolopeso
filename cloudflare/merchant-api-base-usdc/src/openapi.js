export const OPENAPI = {
  openapi: "3.1.0",
  info: {
    title: "Ajolopeso Merchant API",
    version: "0.15.0",
    description: "Base mainnet native USDC payment orders. Intake is controlled by the operator and remains paused until operational readiness checks pass. API routes enforce hashed client-IP and authenticated-identity limits; 429 responses include Retry-After.",
  },
  paths: {
    "/v1/operations/pilot-orders": { post: {
      summary: "Create a single scoped 0.01 USDC pilot while global intake is paused",
      description: "Creates an order only. The payer must independently review and authorize any transfer. Reuse requestId for an identical retry.",
      security: [{ OperationsBearer: [] }],
      requestBody: { required: true, content: { "application/json": { schema: {
        type: "object", additionalProperties: false, required: ["merchantId", "expectedPayer", "requestId"],
        properties: { merchantId: { type: "string", format: "uuid" }, requestId: { type: "string", format: "uuid" },
          expectedPayer: { type: "string", pattern: "^0x[0-9a-fA-F]{40}$", description: "Nonzero payer address distinct from the merchant recipient." } }
      } } } },
      responses: { "201": { description: "Pilot order created. Protect the returned customerToken." },
        "200": { description: "Idempotent replay of the same open pilot." }, "400": { description: "Invalid request or payer." },
        "401": { description: "Operator credential required." }, "409": { description: "Pilot closed or idempotency conflict." },
        "503": { description: "Service must be ready with intake paused and pilot schema installed." } }
    } },
    "/v1/operations/pilot-orders/{orderId}/close": { post: {
      summary: "Revoke a scoped pilot checkout without reversing on-chain payments",
      security: [{ OperationsBearer: [] }],
      parameters: [{ in: "path", name: "orderId", required: true, schema: { type: "string", format: "uuid" } }],
      responses: { "200": { description: "Pilot closed." }, "401": { description: "Operator credential required." },
        "404": { description: "Pilot not found." }, "503": { description: "Pilot schema unavailable." } }
    } },
    "/v1/operations/migrations/recipient-proof": { post: {
      summary: "Apply the recipient verification schema while intake is paused",
      security: [{ OperationsBearer: [] }],
      requestBody: { required: true, content: { "application/json": { schema: { type: "object", additionalProperties: false,
        required: ["confirm"], properties: { confirm: { const: "MIGRAR TITULARIDAD" } } } } } },
      responses: { "200": { description: "Schema ready." }, "409": { description: "Intake must be paused." }, "503": { description: "Migration unavailable." } },
    } },
    "/v1/operations/merchants/{merchantId}/verify-recipient": { post: {
      summary: "Verify an EOA recipient with an expiring personal message signature",
      security: [{ OperationsBearer: [] }],
      parameters: [{ name: "merchantId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
      requestBody: { required: true, content: { "application/json": { schema: { type: "object", additionalProperties: false,
        required: ["issuedAt", "signature"], properties: { issuedAt: { type: "integer" }, signature: { type: "string", pattern: "^0x[0-9a-fA-F]{130}$" } } } } } },
      responses: { "200": { description: "Recipient verified. No funds moved." }, "422": { description: "Invalid or expired proof." }, "503": { description: "Storage unavailable." } },
    } },
    "/v1/operations/router-reconciliation/resolve": { post: {
      summary: "Record an operator-reviewed incident disposition without crediting or transferring funds",
      security: [{ OperationsBearer: [] }],
      requestBody: { required: true, content: { "application/json": { schema: {
        type: "object", additionalProperties: false, required: ["transactionHash", "logIndex", "evidenceRef"],
        properties: { transactionHash: { type: "string", pattern: "^0x[0-9a-fA-F]{64}$" },
          logIndex: { type: "string", pattern: "^(0|[1-9][0-9]{0,9})$" },
          evidenceRef: { type: "string", pattern: "^[A-Za-z0-9][A-Za-z0-9._/-]{7,127}$" } }
      } } } },
      responses: { "200": { description: "Disposition recorded." }, "400": { description: "Invalid input." },
        "401": { description: "Operator credential required." }, "409": { description: "Issue missing or already resolved." } }
    } },
    "/v1/automation/router-reconciliation": { post: {
      summary: "Advance bounded finalized router reconciliation", security: [{ RouterAutomationBearer: [] }],
      responses: { "200": { description: "Cursor processing state. No transaction is signed or sent." },
        "401": { description: "Invalid scoped automation credential." }, "503": { description: "Reconciliation unavailable." } } } },
    "/v1/operations/router-reconciliation": { get: {
      summary: "Inspect router reconciliation readiness and recent review issues", security: [{ OperationsBearer: [] }],
      responses: { "200": { description: "Configuration, cursor, readiness and up to 100 recent issues." },
        "401": { description: "Operator credential required." } } } },
    "/v1/automation/webhooks/dispatch": { post: { summary:"Dispatch due webhooks with a scoped automation bearer", security:[{DispatchBearer:[]}], responses:{"200":{description:"Delivery counts."},"401":{description:"Invalid dispatcher credential."}} } },
    "/v1/merchant/staff": {
      get:{summary:"List staff access metadata",security:[{MerchantBearer:[]}],responses:{"200":{description:"Owner-only staff list."},"403":{description:"Owner access required."}}},
      post:{summary:"Create a scoped staff key",security:[{MerchantBearer:[]}],
        requestBody:{required:true,content:{"application/json":{schema:{type:"object",required:["label","role"],additionalProperties:false,
          properties:{label:{type:"string",minLength:2,maxLength:80},role:{enum:["viewer","analyst","operator"]}}}}}},
        responses:{"201":{description:"Key returned once."},"403":{description:"Owner access required."}}}
    },
    "/v1/merchant/staff/{staffId}/rotate": {
      post:{summary:"Rotate a staff key",security:[{MerchantBearer:[]}],parameters:[{in:"path",name:"staffId",required:true,schema:{type:"string",format:"uuid"}}],
        responses:{"200":{description:"New key returned once. Previous key revoked."},"404":{description:"Active access not found."}}}
    },
    "/v1/merchant/staff/{staffId}/revoke": {
      post:{summary:"Revoke a staff key",security:[{MerchantBearer:[]}],parameters:[{in:"path",name:"staffId",required:true,schema:{type:"string",format:"uuid"}}],
        responses:{"200":{description:"Access revoked."},"404":{description:"Active access not found."}}}
    },

    "/v1/merchant/accounting": {
      get: { summary: "Export merchant accounting classifications, costs and reconciled receipts", security: [{ MerchantBearer: [] }],
        responses: { "200": { description: "Amounts are atomic. Totals are null when truncated. Classification is merchant-attested." } } }
    },
    "/v1/merchant/accounting/entries": {
      post: { summary: "Append a receipt classification or expense record", security: [{ MerchantBearer: [] }],
        parameters: [{ in:"header",name:"Idempotency-Key",required:true,schema:{type:"string",minLength:8,maxLength:128} }],
        requestBody: { required:true, content: { "application/json": { schema: { oneOf: [
          { type:"object",required:["entryType","orderId","kind","bucket","evidenceRef"],additionalProperties:false,
            properties:{entryType:{const:"receipt"},orderId:{type:"string",format:"uuid"},
              kind:{enum:["internal_validation","commercial","donation","grant","investment","other"]},
              bucket:{enum:["general","restricted"]},restrictionRef:{type:"string"},evidenceRef:{type:"string"}} },
          { type:"object",required:["entryType","expenseId","state","currency","amountAtomic","occurredAt","bucket","evidenceRef"],additionalProperties:false,
            properties:{entryType:{const:"expense"},expenseId:{type:"string",format:"uuid"},state:{enum:["committed","paid","cancelled"]},
              currency:{enum:["USDC","ETH","MXN","USD"]},amountAtomic:{type:"string",pattern:"^[1-9][0-9]{0,29}$"},
              occurredAt:{type:"string",format:"date-time"},bucket:{enum:["general","restricted"]},
              restrictionRef:{type:"string"},evidenceRef:{type:"string"}} }
        ] } } } },
        responses:{ "201":{description:"Entry recorded or idempotent replay."},"400":{description:"Invalid entry."},
          "404":{description:"Confirmed merchant order not found."},"409":{description:"Conflicting idempotency key or expense transition."} } }
    },

    "/v1/merchant/refunds": {
      get: { summary: "List full refund requests", security: [{ MerchantBearer: [] }], responses: { "200": { description: "Merchant refund requests." } } },
      post: { summary: "Request a full refund for a confirmed order", security: [{ MerchantBearer: [] }],
        requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["orderId"],
          properties: { orderId: { type: "string", format: "uuid" } }, additionalProperties: false } } } },
        responses: { "201": { description: "Request created or existing request returned. No funds sent." }, "404": { description: "Confirmed order not found." } } },
    },
    "/v1/merchant/refunds/{refundId}/verify": {
      post: { summary: "Verify an independently sent refund transfer", security: [{ MerchantBearer: [] }],
        parameters: [{ in: "path", name: "refundId", required: true, schema: { type: "string", format: "uuid" } }],
        requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["transactionHash","payerAuthorization"],
          properties: { transactionHash: { type: "string", pattern: "^0x[0-9a-fA-F]{64}$" },
            payerAuthorization: { type: "string", pattern: "^0x[0-9a-fA-F]{130}$" } }, additionalProperties: false } } } },
        responses: { "200": { description: "Refund receipt confirmed." }, "202": { description: "Awaiting finality." }, "422": { description: "Evidence does not match." } } },
    },
    "/v1/merchant/orders/export.json": {
      get: { summary: "Export bounded merchant orders as JSON", security: [{ MerchantBearer: [] }],
        parameters: [
          { in: "query", name: "status", schema: { type: "string", enum: ["pending", "confirmed", "cancelled", "expired"] } },
          { in: "query", name: "paymentState", schema: { type: "string", enum: ["pending", "in_review", "confirmed", "expired", "cancelled", "refund_requested", "refunded"] } },
          { in: "query", name: "from", schema: { type: "string", format: "date-time" } },
          { in: "query", name: "to", schema: { type: "string", format: "date-time" } },
          { in: "query", name: "q", schema: { type: "string" } },
          { in: "query", name: "limit", schema: { type: "integer", minimum: 1, maximum: 5000, default: 5000 } },
        ],
        responses: { "200": { description: "Orders and truncation indicator." } } },
    },
    "/v1/merchant/webhook-deliveries": {
      get: {
        summary: "List recent delivery states without endpoint secrets",
        security: [{ MerchantBearer: [] }],
        responses: { "200": { description: "Recent signed webhook deliveries." }, "401": { description: "Invalid merchant credential." }, "429": { description: "Rate limited." } },
      },
    },
    "/v1/operations/webhooks/dispatch": {
      post: {
        summary: "Dispatch up to 20 due signed webhook deliveries",
        security: [{ OperationsBearer: [] }],
        responses: { "200": { description: "Delivery attempt counts." }, "401": { description: "Invalid operator credential." }, "429": { description: "Rate limited." } },
      },
    },
    "/pay/{orderId}": {
      get: {
        summary: "Hosted buyer payment page",
        description: "Capability token is read from the URL fragment and removed before API requests. Buyer signs directly with their wallet; the page does not request token approvals or custody wallet secrets.",
        parameters: [{ in: "path", name: "orderId", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Buyer checkout HTML; the actual order is retrieved with the fragment capability." }, "404": { description: "Unknown route." } },
      },
    },
    "/healthz": {
      get: { summary: "Liveness probe", responses: { "200": { description: "Worker responds; this does not imply payment readiness." } } },
    },
    "/readyz": {
      get: { summary: "Production configuration readiness", responses: { "200": { description: "Configuration, including encrypted backup storage, is ready; payment intake can still be paused." }, "503": { description: "One or more production dependencies are unavailable, including RPCs, required secrets, or encrypted backup storage." } } },
    },
    "/v1/operations/merchants": {
      post: {
        summary: "Register a merchant",
        security: [{ OperationsBearer: [] }],
        requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["name", "recipient"], properties: { name: { type: "string", minLength: 2, maxLength: 120 }, recipient: { type: "string", pattern: "^0x[0-9a-fA-F]{40}$" }, allowedOrigins: { type: "array", maxItems: 20, items: { type: "string", format: "uri" } } }, additionalProperties: false } } } },
        responses: { "201": { description: "Merchant and new API key; the key is shown once." }, "401": { description: "Invalid operator credentials." }, "429": { description: "Operator route rate limit; retry after the Retry-After interval." }, "503": { description: "Rate-limit or merchant storage unavailable." } },
      },
    },
    "/v1/operations/merchants/{merchantId}/rotate-key": {
      post: {
        summary: "Rotate a merchant API key",
        security: [{ OperationsBearer: [] }],
        parameters: [{ in: "path", name: "merchantId", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "New API key shown once; prior key revoked." }, "404": { description: "Active merchant not found." }, "429": { description: "Operator route rate limit; retry after the Retry-After interval." } },
      },
    },
    "/v1/operations/merchants/{merchantId}/disable": {
      post: {
        summary: "Disable a merchant key",
        security: [{ OperationsBearer: [] }],
        parameters: [{ in: "path", name: "merchantId", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Merchant disabled." }, "404": { description: "Active merchant not found." }, "429": { description: "Operator route rate limit; retry after the Retry-After interval." } },
      },
    },
    "/v1/operations/payment-intake": {
      get: { summary: "Read payment intake state", security: [{ OperationsBearer: [] }], responses: { "200": { description: "Current durable pause state." }, "503": { description: "Control row is unavailable." } } },
      post: {
        summary: "Pause or resume intake",
        security: [{ OperationsBearer: [] }],
        requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["paused"], properties: { paused: { type: "boolean" } }, additionalProperties: false } } } },
        responses: { "200": { description: "Control state updated and audited." }, "429": { description: "Operator route rate limit; retry after the Retry-After interval." }, "503": { description: "Resume is allowed only when production readiness checks pass." } },
      },
    },
    "/v1/operations/backups": {
      get: {
        summary: "List encrypted operational database backups",
        security: [{ OperationsBearer: [] }],
        responses: { "200": { description: "Recent backup object keys and metadata; backup contents are never returned." }, "401": { description: "Invalid operator credentials." }, "503": { description: "Private R2 backup storage is unavailable." } },
      },
      post: {
        summary: "Create an encrypted operational database backup",
        security: [{ OperationsBearer: [] }],
        responses: { "201": { description: "AES-256-GCM encrypted D1 transaction snapshot stored in private R2; rate-limit rows are excluded." }, "401": { description: "Invalid operator credentials." }, "413": { description: "Snapshot exceeds the configured row or byte limit." }, "429": { description: "Backup creation is rate-limited; retry after Retry-After." }, "503": { description: "Backup encryption key or private R2 storage is unavailable." } },
      },
    },
    "/v1/operations/backups/download": {
      get: {
        summary: "Download an encrypted operational backup",
        security: [{ OperationsBearer: [] }],
        parameters: [{ in: "query", name: "key", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Encrypted backup envelope only." }, "400": { description: "Invalid object key." }, "401": { description: "Invalid operator credentials." }, "404": { description: "Backup not found." }, "429": { description: "Download rate limit reached." }, "503": { description: "Backup storage unavailable." } },
      },
    },
    "/v1/merchant/orders": {
      post: {
        summary: "Create an idempotent Base USDC order",
        security: [{ MerchantBearer: [] }],
        parameters: [{ in: "header", name: "Idempotency-Key", required: true, schema: { type: "string", minLength: 8, maxLength: 128 } }],
        requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["amountAtomic"], properties: { description: { type: "string", minLength: 1, maxLength: 160, description: "Optional public description shown to the payer. Do not include sensitive data." }, amountAtomic: { type: "string", pattern: "^[1-9][0-9]*$", description: "USDC atomic units (6 decimals)." }, expectedPayer: { type: "string", pattern: "^0x[0-9a-fA-F]{40}$" }, paymentMethod: { type: "string", enum: ["direct", "base-invoice-router"], default: "direct", description: "Router requires an expected payer and an operator-configured, verified treasury and runtime. Its response includes unsigned managerRegistration calldata." }, ttlSeconds: { type: "integer", minimum: 60, maximum: 86400, default: 900 } }, additionalProperties: false } } } },
        responses: { "201": { description: "Created; customerToken is returned once and is required for public order access." }, "200": { description: "Idempotent replay of the same request." }, "409": { description: "Idempotency key reused with different input." }, "429": { description: "Merchant rate limit; retry after the Retry-After interval." }, "503": { description: "Payment intake or rate-limit store is unavailable." } },
      },
      get: {
        summary: "List merchant orders",
        security: [{ MerchantBearer: [] }],
        parameters: [
          { in: "query", name: "status", schema: { type: "string", enum: ["pending", "confirmed", "cancelled", "expired"] } },
          { in: "query", name: "paymentState", schema: { type: "string", enum: ["pending", "in_review", "confirmed", "expired", "cancelled", "refund_requested", "refunded"] }, description: "Exact payment state, including verified refunds. Combined with status when both are provided." },
          { in: "query", name: "from", schema: { type: "string", format: "date-time" } },
          { in: "query", name: "to", schema: { type: "string", format: "date-time" } },
          { in: "query", name: "q", schema: { type: "string", description: "Exact order UUID or transaction hash." } },
          { in: "query", name: "limit", schema: { type: "integer", minimum: 1, maximum: 100, default: 100 } },
          { in: "query", name: "offset", schema: { type: "integer", minimum: 0, maximum: 100000, default: 0 } },
        ],
        responses: { "200": { description: "Filtered page of merchant orders." }, "401": { description: "Invalid API key." }, "429": { description: "Merchant rate limit; retry after the Retry-After interval." }, "503": { description: "Rate-limit store is unavailable." } },
      },
    },
    "/v1/merchant/orders/export.csv": {
      get: {
        summary: "Export reconciliable order records as CSV",
        security: [{ MerchantBearer: [] }],
        parameters: [
          { in: "query", name: "status", schema: { type: "string", enum: ["pending", "confirmed", "cancelled", "expired"] } },
          { in: "query", name: "paymentState", schema: { type: "string", enum: ["pending", "in_review", "confirmed", "expired", "cancelled", "refund_requested", "refunded"] }, description: "Exact payment state, including verified refunds. Combined with status when both are provided." },
          { in: "query", name: "from", schema: { type: "string", format: "date-time" } },
          { in: "query", name: "to", schema: { type: "string", format: "date-time" } },
          { in: "query", name: "q", schema: { type: "string", description: "Exact order UUID or transaction hash." } },
          { in: "query", name: "limit", schema: { type: "integer", minimum: 1, maximum: 5000, default: 5000 } },
        ],
        responses: { "200": { description: "CSV attachment; x-export-truncated indicates whether more rows exist.", content: { "text/csv": { schema: { type: "string" } } } }, "429": { description: "Export rate limit; retry after the Retry-After interval." } },
      },
    },
    "/v1/merchant/orders/{orderId}/cancel": {
      post: {
        summary: "Cancel an unsubmitted pending order",
        security: [{ MerchantBearer: [] }],
        parameters: [{ in: "path", name: "orderId", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Cancelled or already terminal." }, "409": { description: "A payment transaction has already been submitted." }, "429": { description: "Merchant rate limit; retry after the Retry-After interval." } },
      },
    },
    "/v1/public/orders/{orderId}": {
      get: {
        summary: "Read an order using its customer token",
        security: [{ CustomerBearer: [] }],
        parameters: [{ in: "path", name: "orderId", required: true, schema: { type: "string", format: "uuid" } }],
        responses: { "200": { description: "Order instructions and current status. paymentState distinguishes pending, in_review, confirmed, expired, cancelled, refund_requested and refunded. A refund transaction hash is included only after verification." }, "404": { description: "Order or customer token not found." }, "429": { description: "Order capability rate limit; retry after the Retry-After interval." } },
      },
    },
    "/v1/public/orders/{orderId}/transactions": {
      post: {
        summary: "Submit a Base transaction hash for verification",
        security: [{ CustomerBearer: [] }],
        parameters: [{ in: "path", name: "orderId", required: true, schema: { type: "string", format: "uuid" } }],
          requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["transactionHash", "payerAuthorization"], properties: {
            transactionHash: { type: "string", pattern: "^0x[0-9a-fA-F]{64}$" },
            payerAuthorization: { type: "string", pattern: "^0x[0-9a-fA-F]{130}$", description: "EIP-191 signature of paymentAuthorizationMessage(order, transactionHash) by the transaction sender. No transfer permission." }
          }, additionalProperties: false } } } },
        responses: { "200": { description: "Receipt verified and order reconciled." }, "202": { description: "Transaction observed; awaiting finality." }, "409": { description: "Transaction is already claimed or order state changed." }, "422": { description: "Receipt does not match the order." }, "429": { description: "Order capability rate limit; retry after the Retry-After interval." } },
      },
    },
  },
  components: {
    securitySchemes: {
      RouterAutomationBearer: { type: "http", scheme: "bearer", description: "Scoped router reconciliation credential derived from the operations bearer." },
      DispatchBearer: { type:"http", scheme:"bearer", description:"Scoped HMAC-derived webhook dispatcher credential." },
      OperationsBearer: { type: "http", scheme: "bearer", description: "Private operator credential; never placed in the browser or public clients." },
      MerchantBearer: { type: "http", scheme: "bearer", description: "Merchant API key; shown once on creation/rotation." },
      CustomerBearer: { type: "http", scheme: "bearer", description: "Short-lived order access token returned by order creation." },
    },
  },
};
