// Quick test: call BrowserOS MCP via the SDK
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const url = 'http://127.0.0.1:9100/mcp';

const transport = new StreamableHTTPClientTransport(new URL(url), {
  requestInit: {
    headers: {
      'X-BrowserOS-Source': 'test-script',
    },
  },
});

const client = new Client({
  name: 'test-client',
  version: '1.0.0',
});

try {
  await client.connect(transport);
  console.log('Connected successfully');

  // Use callTool to list pages
  const result = await client.callTool({ name: 'list_pages', arguments: {} });
  console.log('list_pages result:');
  console.log(JSON.stringify(result, null, 2));
} catch (e) {
  console.error('Error:', e.message);
}
