import assert from 'node:assert/strict';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InvalidTokenError } from '@modelcontextprotocol/sdk/server/auth/errors.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createHostedMcpApp } from '../dist/http.js';

const silentLogger = { info() {}, warn() {}, error() {} };
const issuerUrl = new URL('https://mcp.paydirt.test');
const resourceUrl = new URL('https://mcp.paydirt.test/mcp');

function oauthProvider() {
  return {
    clientsStore: {
      async getClient() { return undefined; },
      async registerClient(client) {
        return { ...client, client_id: 'test-client', client_id_issued_at: 1 };
      },
    },
    async authorize() { throw new Error('not used'); },
    async challengeForAuthorizationCode() { throw new Error('not used'); },
    async exchangeAuthorizationCode() { throw new Error('not used'); },
    async exchangeRefreshToken() { throw new Error('not used'); },
    async revokeToken() {},
    async verifyAccessToken(token) {
      const match = /^valid-token-(.+)$/.exec(token);
      if (!match) throw new InvalidTokenError('invalid token');
      const userId = match[1];
      return {
        token,
        clientId: 'test-client',
        scopes: ['paydirt:manage'],
        expiresAt: Math.floor(Date.now() / 1000) + 3600,
        resource: resourceUrl,
        extra: {
          userId,
          // A user-scoped grant (spec C1) carries no app.
          appId: userId.startsWith('scoped-') ? null : `app-${userId}`,
          apiToken: `api-token-${userId}`,
        },
      };
    },
  };
}

function hostedOptions(overrides = {}) {
  return {
    allowedHosts: ['127.0.0.1'],
    allowedOrigins: ['https://allowed.example'],
    requestsPerMinute: 100,
    initializeRequestsPerMinute: 10,
    oauthProvider: oauthProvider(),
    issuerUrl,
    resourceUrl,
    logger: silentLogger,
    ...overrides,
  };
}

function listen(app) {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, '127.0.0.1');
    server.once('error', reject);
    server.once('listening', () => resolve(server));
  });
}

function close(server) {
  return new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
}

async function connect(url, token) {
  const client = new Client({ name: 'paydirt-hosted-test', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(url, {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  await client.connect(transport);
  return { client, transport };
}

function toolJson(result) {
  return JSON.parse(result.content[0].text);
}

test('OAuth identity supplies Paydirt credentials and survives a hosted server restart', async (t) => {
  const originalFetch = globalThis.fetch;
  let slackStatusCalls = 0;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    if (!url.startsWith('https://mock.paydirt.invalid')) return originalFetch(input, init);
    const authorization = new Headers(init.headers).get('authorization');
    if (url.endsWith('/api/setup/ensure-ready')) {
      const userId = authorization?.replace('Bearer api-token-', '');
      return Response.json({
        app: { id: `app-${userId}`, api_key: `public-key-${userId}`, feedback_delivery_preference: 'agents' },
        action: 'reused',
        forms: [
          { id: `feature-${userId}`, type: 'feature_request', name: 'Suggest a Feature', created: false },
          { id: `trial-${userId}`, type: 'trial_expiration', name: 'Trial Cancellation Feedback', created: false },
          { id: `cancel-${userId}`, type: 'cancellation', name: 'Cancellation Feedback', created: false },
        ],
      });
    }
    if (url.includes('/api/slack/') && url.endsWith('/status')) {
      slackStatusCalls += 1;
      return Response.json({
        connected: true,
        default_channel_id: 'C123',
        default_channel_name: 'paydirt-cancellation-feedback',
        form_count: 3,
        assigned_form_count: 3,
        all_forms_assigned: true,
      });
    }
    if (url.endsWith('/api/apps')) {
      if (!authorization?.startsWith('Bearer api-token-')) {
        return Response.json({ error: 'unauthorized' }, { status: 401 });
      }
      return Response.json({ apps: [{ id: authorization.replace('Bearer api-token-', 'app-') }] });
    }
    return Response.json({ error: 'not found' }, { status: 404 });
  };
  process.env.PAYDIRT_API_URL = 'https://mock.paydirt.invalid';
  t.after(() => {
    globalThis.fetch = originalFetch;
    delete process.env.PAYDIRT_API_URL;
  });

  const firstServer = await listen(createHostedMcpApp(hostedOptions()));
  const firstAddress = firstServer.address();
  const first = await connect(new URL(`http://127.0.0.1:${firstAddress.port}/mcp`), 'valid-token-alice');

  const tools = await first.client.listTools();
  assert.ok(tools.tools.some((tool) => tool.name === 'paydirt_begin_setup'));
  assert.ok(tools.tools.some((tool) => tool.name === 'paydirt_get_responses'));
  const catalog = await fetch(`http://127.0.0.1:${firstAddress.port}/tools.json`).then((response) => response.json());
  assert.deepEqual(catalog.tools, tools.tools, 'public catalog must match the actual MCP capability surface');
  assert.equal(first.client.getServerVersion().websiteUrl, 'https://www.paydirt.ai/docs');

  const confirmation = toolJson(await first.client.callTool({
    name: 'paydirt_begin_setup',
    arguments: { app_name: 'Hosted Test', subscription_provider: 'none' },
  }));
  assert.equal(confirmation.status, 'confirmation_required');
  assert.deepEqual(confirmation.next_arguments.use_cases, ['feature_request']);

  const wrongApp = toolJson(await first.client.callTool({
    name: 'paydirt_begin_setup',
    arguments: { ...confirmation.next_arguments, app_id: 'app-bob' },
  }));
  assert.equal(wrongApp.status, 'error');
  assert.match(wrongApp.message, /different app/);

  const setup = toolJson(await first.client.callTool({
    name: 'paydirt_begin_setup',
    arguments: confirmation.next_arguments,
  }));
  assert.equal(setup.status, 'ready');
  assert.equal(setup.installation.app_id, 'app-alice');
  assert.equal(setup.installation.ios.install_verification.form_id, 'feature-alice');
  assert.equal(setup.installation.slack.required_for_setup, false);
  assert.equal(slackStatusCalls, 0);

  const apps = toolJson(await first.client.callTool({ name: 'paydirt_list_apps', arguments: {} }));
  assert.equal(apps[0].id, 'app-alice');

  await first.client.close();
  firstServer.closeAllConnections();
  if (firstServer.listening) await close(firstServer);

  const restartedServer = await listen(createHostedMcpApp(hostedOptions()));
  const restartedAddress = restartedServer.address();
  const restarted = await connect(
    new URL(`http://127.0.0.1:${restartedAddress.port}/mcp`),
    'valid-token-alice'
  );
  t.after(async () => {
    await restarted.client.close();
    restartedServer.closeAllConnections();
    if (restartedServer.listening) await close(restartedServer);
  });

  const afterRestart = toolJson(await restarted.client.callTool({ name: 'paydirt_list_apps', arguments: {} }));
  assert.equal(afterRestart[0].id, 'app-alice');
});

test('hosted endpoint publishes OAuth metadata and enforces host, origin, bearer, content, and rate limits', async (t) => {
  const app = createHostedMcpApp(hostedOptions({ requestsPerMinute: 10, initializeRequestsPerMinute: 2 }));
  const httpServer = await listen(app);
  t.after(async () => {
    httpServer.closeAllConnections();
    if (httpServer.listening) await close(httpServer);
  });
  const address = httpServer.address();
  const base = `http://127.0.0.1:${address.port}`;

  const landing = await fetch(base);
  assert.equal(landing.status, 200);
  assert.match(landing.headers.get('content-type'), /text\/html/);
  assert.match(await landing.text(), /Tool catalog and safety annotations/);
  const guide = await fetch(`${base}/llms.txt`);
  assert.equal(guide.status, 200);
  assert.match(await guide.text(), /paydirt_get_feedback_digest/);
  const catalog = await fetch(`${base}/tools.json`).then((response) => response.json());
  assert.equal(catalog.endpoint, resourceUrl.href);
  assert.ok(catalog.tools.length >= 22);
  const catalogNames = catalog.tools.map((tool) => tool.name);
  assert.equal(catalogNames.includes('paydirt_begin_setup'), true);
  assert.equal(catalogNames.includes('paydirt_finish_setup'), false, 'hosted connections have no setup session to finish');
  assert.equal(catalogNames.includes('paydirt_setup'), false);
  assert.equal(JSON.stringify(catalog).includes('api-token-'), false);
  const discoveryResponse = await fetch(`${base}/.well-known/mcp`);
  assert.equal(discoveryResponse.status, 200);
  const discovery = await discoveryResponse.json();
  assert.equal(discovery.endpoint, resourceUrl.href);
  assert.equal(discovery.schema_version, '1');
  assert.equal(discovery.authentication.required, true);
  assert.equal(discovery.authentication.type, 'oauth2');
  assert.equal(discovery.authentication.protected_resource_metadata, `${issuerUrl.origin}/.well-known/oauth-protected-resource/mcp`);
  assert.equal(discovery.tool_catalog, `${issuerUrl.origin}/tools.json`);
  assert.equal(discovery.documentation, 'https://www.paydirt.ai/mcp');
  assert.match(discovery.note, /Paydirt-specific/);
  assert.deepEqual(discovery.transports[0], { type: 'streamable-http', url: resourceUrl.href, authentication: 'oauth2' });

  const malformed = await fetch(`${base}/mcp`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{',
  });
  assert.equal(malformed.status, 400);
  const oversized = await fetch(`${base}/mcp`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: 'x'.repeat(110_000) }),
  });
  assert.equal(oversized.status, 413);

  const health = await fetch(`${base}/healthz`);
  assert.equal(health.status, 200);
  assert.equal((await health.json()).authorization, 'oauth-2.1');
  assert.equal(health.headers.get('x-powered-by'), null);

  const platformHealth = await fetch(`${base}/healthz`, { headers: { Host: 'railway-health.internal' } });
  assert.equal(platformHealth.status, 200);

  const metadata = await fetch(`${base}/.well-known/oauth-protected-resource/mcp`);
  assert.equal(metadata.status, 200);
  const metadataBody = await metadata.json();
  assert.equal(metadataBody.resource, resourceUrl.href.replace(/\/$/, ''));
  assert.deepEqual(metadataBody.scopes_supported, ['paydirt:manage']);

  const authorizationMetadata = await fetch(`${base}/.well-known/oauth-authorization-server`);
  assert.equal(authorizationMetadata.status, 200);
  const authorizationBody = await authorizationMetadata.json();
  assert.equal(authorizationBody.issuer, issuerUrl.href);
  assert.equal(authorizationBody.code_challenge_methods_supported[0], 'S256');
  assert.deepEqual(authorizationBody.token_endpoint_auth_methods_supported, ['none']);
  assert.deepEqual(authorizationBody.revocation_endpoint_auth_methods_supported, ['none']);
  assert.match(authorizationBody.registration_endpoint, /\/register$/);

  const invalidHost = await fetch(`${base}/mcp`, {
    method: 'POST',
    headers: {
      Host: 'evil.example',
      Authorization: 'Bearer valid-token-alice',
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
  });
  assert.ok([400, 403].includes(invalidHost.status));

  const invalidOrigin = await fetch(`${base}/mcp`, {
    method: 'POST',
    headers: {
      Origin: 'https://evil.example',
      Authorization: 'Bearer valid-token-alice',
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
  });
  assert.equal(invalidOrigin.status, 403);

  const unauthorized = await fetch(`${base}/mcp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
  });
  assert.equal(unauthorized.status, 401);
  assert.match(unauthorized.headers.get('www-authenticate'), /resource_metadata=/);

  const wrongContentType = await fetch(`${base}/mcp`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer valid-token-alice',
      'Content-Type': 'text/plain',
      Accept: 'application/json, text/event-stream',
    },
    body: '{}',
  });
  assert.equal(wrongContentType.status, 415);

  const wrongAccept = await fetch(`${base}/mcp`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer valid-token-alice',
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
  });
  assert.equal(wrongAccept.status, 406);

  const mismatchedRoutingHeader = await fetch(`${base}/mcp`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer valid-token-alice',
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'Mcp-Method': 'tools/list',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'initialize', params: {} }),
  });
  assert.equal(mismatchedRoutingHeader.status, 400);

  let rateLimited;
  for (let id = 3; id < 18; id += 1) {
    const response = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-token-alice',
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id, method: 'initialize', params: {} }),
    });
    if (response.status === 429) {
      rateLimited = response;
      break;
    }
  }
  assert.equal(rateLimited?.status, 429);
  assert.ok(rateLimited.headers.get('retry-after'));
});

test('the hourly registration cap is the configured one, not the OAuth library default', async (t) => {
  const provider = oauthProvider();
  let registered = 0;
  provider.clientsStore.registerClient = async (client) => {
    registered += 1;
    return { ...client, client_id: `client-${registered}`, client_id_issued_at: 1 };
  };
  const app = createHostedMcpApp(hostedOptions({ oauthProvider: provider, registrationsPerHour: 3 }));
  const httpServer = await listen(app);
  t.after(async () => {
    httpServer.closeAllConnections();
    if (httpServer.listening) await close(httpServer);
  });
  const base = `http://127.0.0.1:${httpServer.address().port}`;
  const statuses = [];
  for (let id = 0; id < 4; id += 1) {
    const response = await fetch(`${base}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_name: `test-${id}`,
        redirect_uris: ['http://127.0.0.1/callback'],
        token_endpoint_auth_method: 'none',
      }),
    });
    statuses.push(response.status);
  }
  assert.deepEqual(statuses, [201, 201, 201, 429]);
  assert.equal(registered, 3);
});

test('dynamic client registration is independently rate limited', async (t) => {
  const registeredClients = [];
  const provider = oauthProvider();
  provider.clientsStore.registerClient = async (client) => {
    registeredClients.push(client);
    return { ...client, client_id: `client-${registeredClients.length}`, client_id_issued_at: 1 };
  };
  const app = createHostedMcpApp(hostedOptions({ oauthProvider: provider }));
  const httpServer = await listen(app);
  t.after(async () => {
    httpServer.closeAllConnections();
    if (httpServer.listening) await close(httpServer);
  });
  const address = httpServer.address();
  const base = `http://127.0.0.1:${address.port}`;
  let rateLimited;
  for (let id = 0; id < 25; id += 1) {
    const response = await fetch(`${base}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_name: `test-${id}`,
        redirect_uris: ['http://127.0.0.1/callback'],
        token_endpoint_auth_method: 'none',
      }),
    });
    if (response.status === 429) {
      rateLimited = response;
      break;
    }
  }
  assert.equal(rateLimited?.status, 429);
  assert.ok(rateLimited.headers.get('retry-after'));
  assert.equal((await rateLimited.json()).error, 'temporarily_unavailable');
});

test('a user-scoped hosted grant creates the app through ensure-ready and keeps it for later tool calls', async (t) => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  let preference = 'unconfigured';
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    if (!url.startsWith('https://mock.paydirt.invalid')) return originalFetch(input, init);
    const { pathname } = new URL(url);
    const method = init.method || 'GET';
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method, pathname, body });
    if (pathname === '/api/setup/ensure-ready') {
      return Response.json({
        app: { id: 'app-new', api_key: 'public-key-new', feedback_delivery_preference: preference },
        action: 'created',
        forms: [
          { id: 'feature-new', type: 'feature_request', name: 'Suggest a Feature', created: true },
          { id: 'trial-new', type: 'trial_expiration', name: 'Trial Cancellation', created: true },
          { id: 'cancel-new', type: 'cancellation', name: 'Subscription Cancellation', created: true },
        ],
      });
    }
    if (pathname === '/api/apps/app-new' && method === 'PUT') {
      preference = body.feedback_delivery_preference;
      return Response.json({ app: { id: 'app-new', api_key: 'public-key-new', feedback_delivery_preference: preference } });
    }
    if (pathname === '/api/slack/app-new/status') {
      return Response.json({ connected: false, all_forms_assigned: false });
    }
    if (pathname === '/api/apps/app-new/forms') {
      return Response.json({ forms: [
        { id: 'feature-new', type: 'feature_request', name: 'Suggest a Feature', prompt: ' What should we build next? ' },
        { id: 'cancel-new', type: 'cancellation', name: 'Subscription Cancellation', prompt: 'Why did you cancel?' },
        { id: 'trial-new', type: 'trial_expiration', name: 'Trial Cancellation', prompt: '' },
      ] });
    }
    if (pathname === '/api/responses/app/app-new') {
      return Response.json({ responses: [{ id: 'r1', form_id: 'feature-new', conversation: [{ role: 'user', content: 'Widgets!' }] }] });
    }
    return Response.json({ error: 'not found' }, { status: 404 });
  };
  process.env.PAYDIRT_API_URL = 'https://mock.paydirt.invalid';
  const httpServer = await listen(createHostedMcpApp(hostedOptions()));
  const { client } = await connect(new URL(`http://127.0.0.1:${httpServer.address().port}/mcp`), 'valid-token-scoped-carol');
  t.after(async () => {
    globalThis.fetch = originalFetch;
    delete process.env.PAYDIRT_API_URL;
    await client.close();
    httpServer.closeAllConnections();
    if (httpServer.listening) await close(httpServer);
  });

  const confirmed = {
    app_name: 'Carol App',
    bundle_id: 'com.carol.app',
    subscription_provider: 'storekit',
    form_plan_confirmed: true,
    use_cases: ['feature_request', 'trial_cancellation', 'subscription_cancellation'],
  };
  // A user-scoped grant must name the app; it never falls back to the account's most recent app.
  const unnamed = { ...confirmed, app_name: '  ' };
  delete unnamed.bundle_id;
  const needsIdentity = toolJson(await client.callTool({ name: 'paydirt_begin_setup', arguments: unnamed }));
  assert.equal(needsIdentity.success, false);
  assert.match(needsIdentity.message, /PRODUCT_BUNDLE_IDENTIFIER/);
  assert.match(needsIdentity.message, /bundle_id \(and app_name\)/);
  assert.equal(calls.some((call) => call.pathname === '/api/setup/ensure-ready'), false);

  const needsDelivery = toolJson(await client.callTool({ name: 'paydirt_begin_setup', arguments: confirmed }));
  assert.equal(needsDelivery.status, 'delivery_selection_required');
  assert.equal(needsDelivery.app_id, 'app-new');
  const ensureReady = calls.find((call) => call.pathname === '/api/setup/ensure-ready');
  assert.equal(ensureReady.body.app_id, undefined, 'user-scoped grants send no app_id');
  assert.equal(ensureReady.body.bundle_id, 'com.carol.app');
  assert.equal(calls.some((call) => call.method === 'PUT'), false, 'no destination is assumed');

  const ready = toolJson(await client.callTool({
    name: 'paydirt_begin_setup',
    arguments: { ...confirmed, destinations: ['slack', 'claude-code'] },
  }));
  assert.equal(ready.status, 'ready');
  assert.equal(ready.installation.app_id, 'app-new');
  assert.equal(ready.installation.delivery.selected, 'both');
  assert.ok(ready.installation.agent_actions.some((action) => action.includes('Slack, in parallel: call paydirt_connect_slack now')));
  assert.deepEqual(calls.find((call) => call.method === 'PUT').body, { feedback_delivery_preference: 'both' });

  // The reply carries a preview the agent shows in chat before building anything.
  const preview = Object.fromEntries(ready.installation.preview.forms.map((form) => [form.form_id, form]));
  assert.deepEqual(Object.keys(preview).sort(), ['cancel-new', 'feature-new', 'trial-new']);
  assert.equal(preview['feature-new'].name, 'Suggest a Feature');
  assert.equal(preview['feature-new'].opening_question, 'What should we build next?');
  assert.match(preview['feature-new'].appears, /taps Suggest a Feature \(settings\)/);
  assert.equal(preview['cancel-new'].opening_question, 'Why did you cancel?');
  assert.equal(preview['trial-new'].opening_question, null, 'a form with no question text is not given an invented one');
  const actions = ready.installation.agent_actions;
  const previewStep = actions.findIndex((action) => action.startsWith('2a. Preview (now, before building)'));
  assert.ok(previewStep > 0 && previewStep < actions.findIndex((action) => action.startsWith('4. Build')), 'the preview comes before the build');

  // The next HTTP request re-reads the token; the session must keep the app setup chose.
  const waited = toolJson(await client.callTool({ name: 'paydirt_wait_for_response', arguments: { timeout_seconds: 5 } }));
  assert.equal(waited.status, 'received');
  assert.equal(waited.app_id, 'app-new');
});
