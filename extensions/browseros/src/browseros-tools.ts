export type BrowserOSToolAccess = 'readonly' | 'interactive' | 'write' | 'sensitive';

export type BrowserOSToolCategory =
  | 'page-navigation'
  | 'content-observation'
  | 'interaction'
  | 'file-export'
  | 'window-management'
  | 'tab-groups'
  | 'bookmarks'
  | 'history';

export type BrowserOSToolDefinition = {
  name: string;
  description: string;
  category: BrowserOSToolCategory;
  access: BrowserOSToolAccess;
};

export const BROWSEROS_LIST_PAGES_TOOL_NAME = 'list_pages';
export const BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME = 'get_active_page';
export const BROWSEROS_NAVIGATE_PAGE_TOOL_NAME = 'navigate_page';
export const BROWSEROS_NEW_PAGE_TOOL_NAME = 'new_page';
export const BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME = 'take_snapshot';
export const BROWSEROS_TAKE_SCREENSHOT_TOOL_NAME = 'take_screenshot';
export const BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME = 'evaluate_script';
export const BROWSEROS_GET_CONSOLE_LOGS_TOOL_NAME = 'get_console_logs';
export const BROWSEROS_CLICK_TOOL_NAME = 'click';
export const BROWSEROS_HOVER_TOOL_NAME = 'hover';
export const BROWSEROS_HOVER_AT_TOOL_NAME = 'hover_at';
export const BROWSEROS_TYPE_AT_TOOL_NAME = 'type_at';
export const BROWSEROS_DRAG_AT_TOOL_NAME = 'drag_at';
export const BROWSEROS_FOCUS_TOOL_NAME = 'focus';
export const BROWSEROS_FILL_TOOL_NAME = 'fill';
export const BROWSEROS_CLEAR_TOOL_NAME = 'clear';
export const BROWSEROS_PRESS_KEY_TOOL_NAME = 'press_key';
export const BROWSEROS_CHECK_TOOL_NAME = 'check';
export const BROWSEROS_UNCHECK_TOOL_NAME = 'uncheck';
export const BROWSEROS_SELECT_OPTION_TOOL_NAME = 'select_option';
export const BROWSEROS_UPLOAD_FILE_TOOL_NAME = 'upload_file';
export const BROWSEROS_DOWNLOAD_FILE_TOOL_NAME = 'download_file';

export const browserOSTools = [
  {
    name: BROWSEROS_LIST_PAGES_TOOL_NAME,
    description: 'List BrowserOS pages available through the environment MCP endpoint.',
    category: 'page-navigation',
    access: 'readonly',
  },
  {
    name: BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
    description: 'Get the currently focused BrowserOS page or tab.',
    category: 'page-navigation',
    access: 'readonly',
  },
  {
    name: BROWSEROS_NAVIGATE_PAGE_TOOL_NAME,
    description: 'Navigate a BrowserOS page to a URL.',
    category: 'page-navigation',
    access: 'interactive',
  },
  {
    name: BROWSEROS_NEW_PAGE_TOOL_NAME,
    description: 'Open a new BrowserOS page.',
    category: 'page-navigation',
    access: 'interactive',
  },
  {
    name: 'new_hidden_page',
    description: 'Open a new hidden BrowserOS page.',
    category: 'page-navigation',
    access: 'interactive',
  },
  {
    name: 'show_page',
    description: 'Show or focus an existing BrowserOS page.',
    category: 'page-navigation',
    access: 'interactive',
  },
  {
    name: 'close_page',
    description: 'Close a BrowserOS page.',
    category: 'page-navigation',
    access: 'write',
  },
  {
    name: 'move_page',
    description: 'Move a BrowserOS page between windows or positions.',
    category: 'page-navigation',
    access: 'interactive',
  },
  {
    name: 'get_page_content',
    description: 'Extract the current BrowserOS page as clean Markdown.',
    category: 'content-observation',
    access: 'readonly',
  },
  {
    name: 'get_page_links',
    description: 'Extract the current BrowserOS page links with deduplication.',
    category: 'content-observation',
    access: 'readonly',
  },
  {
    name: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
    description: 'Get an accessibility snapshot of the current BrowserOS page.',
    category: 'content-observation',
    access: 'readonly',
  },
  {
    name: BROWSEROS_TAKE_SCREENSHOT_TOOL_NAME,
    description: 'Capture a screenshot of the current BrowserOS page.',
    category: 'content-observation',
    access: 'readonly',
  },
  {
    name: 'take_enhanced_snapshot',
    description: 'Get an enhanced accessibility snapshot of the current BrowserOS page.',
    category: 'content-observation',
    access: 'readonly',
  },
  {
    name: 'get_dom',
    description: 'Read the current BrowserOS page DOM.',
    category: 'content-observation',
    access: 'readonly',
  },
  {
    name: 'search_dom',
    description: 'Search the current BrowserOS page DOM.',
    category: 'content-observation',
    access: 'readonly',
  },
  {
    name: BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
    description: 'Evaluate JavaScript in the current BrowserOS page.',
    category: 'content-observation',
    access: 'sensitive',
  },
  {
    name: BROWSEROS_GET_CONSOLE_LOGS_TOOL_NAME,
    description: 'Read BrowserOS page console output, warnings, errors, and exceptions.',
    category: 'content-observation',
    access: 'readonly',
  },
  {
    name: BROWSEROS_CLICK_TOOL_NAME,
    description: 'Click an element on the current BrowserOS page.',
    category: 'interaction',
    access: 'interactive',
  },
  {
    name: 'click_at',
    description: 'Click page coordinates in the current BrowserOS page.',
    category: 'interaction',
    access: 'interactive',
  },
  {
    name: BROWSEROS_HOVER_AT_TOOL_NAME,
    description: 'Hover page coordinates in the current BrowserOS page.',
    category: 'interaction',
    access: 'interactive',
  },
  {
    name: BROWSEROS_TYPE_AT_TOOL_NAME,
    description: 'Click page coordinates and type text in the current BrowserOS page.',
    category: 'interaction',
    access: 'interactive',
  },
  {
    name: BROWSEROS_DRAG_AT_TOOL_NAME,
    description: 'Drag from one coordinate to another in the current BrowserOS page.',
    category: 'interaction',
    access: 'interactive',
  },
  {
    name: BROWSEROS_HOVER_TOOL_NAME,
    description: 'Hover over an element on the current BrowserOS page.',
    category: 'interaction',
    access: 'interactive',
  },
  {
    name: BROWSEROS_FOCUS_TOOL_NAME,
    description: 'Focus an element on the current BrowserOS page.',
    category: 'interaction',
    access: 'interactive',
  },
  {
    name: BROWSEROS_FILL_TOOL_NAME,
    description: 'Fill an input on the current BrowserOS page.',
    category: 'interaction',
    access: 'interactive',
  },
  {
    name: BROWSEROS_CLEAR_TOOL_NAME,
    description: 'Clear an input on the current BrowserOS page.',
    category: 'interaction',
    access: 'interactive',
  },
  {
    name: BROWSEROS_CHECK_TOOL_NAME,
    description: 'Check a checkbox or similar control on the current BrowserOS page.',
    category: 'interaction',
    access: 'interactive',
  },
  {
    name: BROWSEROS_UNCHECK_TOOL_NAME,
    description: 'Uncheck a checkbox or similar control on the current BrowserOS page.',
    category: 'interaction',
    access: 'interactive',
  },
  {
    name: BROWSEROS_SELECT_OPTION_TOOL_NAME,
    description: 'Select an option in a control on the current BrowserOS page.',
    category: 'interaction',
    access: 'interactive',
  },
  {
    name: BROWSEROS_PRESS_KEY_TOOL_NAME,
    description: 'Press a keyboard key in the current BrowserOS page.',
    category: 'interaction',
    access: 'interactive',
  },
  {
    name: 'drag',
    description: 'Drag an element or region in the current BrowserOS page.',
    category: 'interaction',
    access: 'interactive',
  },
  {
    name: 'scroll',
    description: 'Scroll the current BrowserOS page or element.',
    category: 'interaction',
    access: 'interactive',
  },
  {
    name: BROWSEROS_UPLOAD_FILE_TOOL_NAME,
    description:
      'Upload files by setting a real <input type=file>; use selector or backendNodeId, not the OS file picker.',
    category: 'interaction',
    access: 'write',
  },
  {
    name: 'handle_dialog',
    description: 'Accept, dismiss, or respond to a browser dialog.',
    category: 'interaction',
    access: 'interactive',
  },
  {
    name: 'save_pdf',
    description: 'Save the current BrowserOS page as a PDF.',
    category: 'file-export',
    access: 'write',
  },
  {
    name: 'save_screenshot',
    description: 'Save a BrowserOS page screenshot to a file.',
    category: 'file-export',
    access: 'write',
  },
  {
    name: BROWSEROS_DOWNLOAD_FILE_TOOL_NAME,
    description: 'Download a file through BrowserOS.',
    category: 'file-export',
    access: 'write',
  },
  {
    name: 'list_windows',
    description: 'List BrowserOS windows.',
    category: 'window-management',
    access: 'readonly',
  },
  {
    name: 'create_window',
    description: 'Create a BrowserOS window.',
    category: 'window-management',
    access: 'interactive',
  },
  {
    name: 'create_hidden_window',
    description: 'Create a hidden BrowserOS window.',
    category: 'window-management',
    access: 'interactive',
  },
  {
    name: 'close_window',
    description: 'Close a BrowserOS window.',
    category: 'window-management',
    access: 'write',
  },
  {
    name: 'activate_window',
    description: 'Activate a BrowserOS window.',
    category: 'window-management',
    access: 'interactive',
  },
  {
    name: 'list_tab_groups',
    description: 'List BrowserOS tab groups.',
    category: 'tab-groups',
    access: 'readonly',
  },
  {
    name: 'group_tabs',
    description: 'Group BrowserOS tabs.',
    category: 'tab-groups',
    access: 'interactive',
  },
  {
    name: 'update_tab_group',
    description: 'Update a BrowserOS tab group.',
    category: 'tab-groups',
    access: 'interactive',
  },
  {
    name: 'ungroup_tabs',
    description: 'Remove BrowserOS tabs from a tab group.',
    category: 'tab-groups',
    access: 'interactive',
  },
  {
    name: 'close_tab_group',
    description: 'Close a BrowserOS tab group.',
    category: 'tab-groups',
    access: 'write',
  },
  {
    name: 'get_bookmarks',
    description: 'Read BrowserOS bookmarks.',
    category: 'bookmarks',
    access: 'readonly',
  },
  {
    name: 'search_bookmarks',
    description: 'Search BrowserOS bookmarks.',
    category: 'bookmarks',
    access: 'readonly',
  },
  {
    name: 'create_bookmark',
    description: 'Create a BrowserOS bookmark.',
    category: 'bookmarks',
    access: 'write',
  },
  {
    name: 'remove_bookmark',
    description: 'Remove a BrowserOS bookmark.',
    category: 'bookmarks',
    access: 'write',
  },
  {
    name: 'update_bookmark',
    description: 'Update a BrowserOS bookmark.',
    category: 'bookmarks',
    access: 'write',
  },
  {
    name: 'move_bookmark',
    description: 'Move a BrowserOS bookmark.',
    category: 'bookmarks',
    access: 'write',
  },
  {
    name: 'search_history',
    description: 'Search BrowserOS browsing history.',
    category: 'history',
    access: 'readonly',
  },
  {
    name: 'get_recent_history',
    description: 'Read recent BrowserOS browsing history.',
    category: 'history',
    access: 'readonly',
  },
  {
    name: 'delete_history_url',
    description: 'Delete a BrowserOS history URL.',
    category: 'history',
    access: 'write',
  },
  {
    name: 'delete_history_range',
    description: 'Delete BrowserOS history in a time range.',
    category: 'history',
    access: 'write',
  },
] as const satisfies readonly BrowserOSToolDefinition[];

export const browserOSToolNames = browserOSTools.map((tool) => tool.name);
export const browserOSReadOnlyToolNames = browserOSTools
  .filter((tool) => tool.access === 'readonly')
  .map((tool) => tool.name);
export const browserOSControlledToolNames = browserOSTools
  .filter((tool) => tool.access !== 'readonly')
  .map((tool) => tool.name);
