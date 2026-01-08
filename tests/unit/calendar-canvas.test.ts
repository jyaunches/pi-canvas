/**
 * Unit tests for CalendarCanvas component
 * These run in-process so we can get coverage metrics
 */

import { describe, test, expect, mock } from "bun:test";

// We need to extract the CalendarCanvas class or test through the extension
// For now, let's test the helper functions by importing the extension

// Mock the pi extension API
function createMockTheme() {
  return {
    fg: (color: string, text: string) => text,
    bg: (color: string, text: string) => text,
    bold: (text: string) => text,
    dim: (text: string) => text,
    italic: (text: string) => text,
    underline: (text: string) => text,
  };
}

function createMockExtensionAPI() {
  const registeredTools = new Map<string, any>();
  const registeredCommands = new Map<string, any>();
  const eventHandlers = new Map<string, Function[]>();

  return {
    registerTool: mock((tool: any) => {
      registeredTools.set(tool.name, tool);
    }),
    registerCommand: mock((name: string, options: any) => {
      registeredCommands.set(name, options);
    }),
    on: mock((event: string, handler: Function) => {
      if (!eventHandlers.has(event)) {
        eventHandlers.set(event, []);
      }
      eventHandlers.get(event)!.push(handler);
    }),
    _registeredTools: registeredTools,
    _registeredCommands: registeredCommands,
    _eventHandlers: eventHandlers,
  };
}

function createMockContext(hasUI: boolean = true) {
  return {
    hasUI,
    ui: {
      notify: mock(() => {}),
      setStatus: mock(() => {}),
      custom: mock(async (factory: Function) => {
        // Simulate the custom UI flow
        const theme = createMockTheme();
        let result: any = null;
        const done = (r: any) => { result = r; };
        
        const component = factory(
          { requestRender: () => {} },
          theme,
          done
        );
        
        // Render once to test
        const lines = component.render(120);
        
        // Simulate escape to cancel
        component.handleInput("\x1b");
        
        return result ?? { action: "cancelled" };
      }),
    },
  };
}

describe("Pi Canvas Extension - Unit Tests", () => {
  
  describe("Extension Registration", () => {
    test("registers all three canvas tools", async () => {
      const api = createMockExtensionAPI();
      
      // Import and run extension
      const extensionModule = await import("../../pi-extension/index.ts");
      extensionModule.default(api as any);
      
      expect(api._registeredTools.has("canvas_calendar")).toBe(true);
      expect(api._registeredTools.has("canvas_document")).toBe(true);
      expect(api._registeredTools.has("canvas_flights")).toBe(true);
    });

    test("registers /calendar command", async () => {
      const api = createMockExtensionAPI();
      
      const extensionModule = await import("../../pi-extension/index.ts");
      extensionModule.default(api as any);
      
      expect(api._registeredCommands.has("calendar")).toBe(true);
    });

    test("registers session_start event handler", async () => {
      const api = createMockExtensionAPI();
      
      const extensionModule = await import("../../pi-extension/index.ts");
      extensionModule.default(api as any);
      
      expect(api._eventHandlers.has("session_start")).toBe(true);
    });

    test("canvas_calendar tool has correct metadata", async () => {
      const api = createMockExtensionAPI();
      
      const extensionModule = await import("../../pi-extension/index.ts");
      extensionModule.default(api as any);
      
      const tool = api._registeredTools.get("canvas_calendar");
      expect(tool.name).toBe("canvas_calendar");
      expect(tool.label).toBe("Calendar Canvas");
      expect(tool.description).toContain("calendar");
      expect(tool.parameters).toBeDefined();
    });

    test("canvas_document tool has correct metadata", async () => {
      const api = createMockExtensionAPI();
      
      const extensionModule = await import("../../pi-extension/index.ts");
      extensionModule.default(api as any);
      
      const tool = api._registeredTools.get("canvas_document");
      expect(tool.name).toBe("canvas_document");
      expect(tool.label).toBe("Document Canvas");
      expect(tool.description).toContain("document");
    });

    test("canvas_flights tool has correct metadata", async () => {
      const api = createMockExtensionAPI();
      
      const extensionModule = await import("../../pi-extension/index.ts");
      extensionModule.default(api as any);
      
      const tool = api._registeredTools.get("canvas_flights");
      expect(tool.name).toBe("canvas_flights");
      expect(tool.label).toBe("Flight Canvas");
      expect(tool.description).toContain("flight");
    });
  });

  describe("Tool Execution - No UI", () => {
    test("canvas_calendar returns error when no UI", async () => {
      const api = createMockExtensionAPI();
      
      const extensionModule = await import("../../pi-extension/index.ts");
      extensionModule.default(api as any);
      
      const tool = api._registeredTools.get("canvas_calendar");
      const ctx = createMockContext(false); // hasUI = false
      
      const result = await tool.execute(
        "tool-1",
        { title: "Test Calendar" },
        undefined,
        ctx,
        undefined
      );
      
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("interactive mode");
    });

    test("canvas_document returns error when no UI", async () => {
      const api = createMockExtensionAPI();
      
      const extensionModule = await import("../../pi-extension/index.ts");
      extensionModule.default(api as any);
      
      const tool = api._registeredTools.get("canvas_document");
      const ctx = createMockContext(false);
      
      const result = await tool.execute(
        "tool-1",
        { content: "Test content", title: "Test Doc" },
        undefined,
        ctx,
        undefined
      );
      
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("interactive mode");
    });

    test("canvas_flights returns error when no UI", async () => {
      const api = createMockExtensionAPI();
      
      const extensionModule = await import("../../pi-extension/index.ts");
      extensionModule.default(api as any);
      
      const tool = api._registeredTools.get("canvas_flights");
      const ctx = createMockContext(false);
      
      const result = await tool.execute(
        "tool-1",
        { flights: [] },
        undefined,
        ctx,
        undefined
      );
      
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("interactive mode");
    });
  });

  describe("/calendar Command", () => {
    test("notifies error when no UI available", async () => {
      const api = createMockExtensionAPI();
      
      const extensionModule = await import("../../pi-extension/index.ts");
      extensionModule.default(api as any);
      
      const command = api._registeredCommands.get("calendar");
      const ctx = createMockContext(false);
      
      await command.handler("", ctx);
      
      expect(ctx.ui.notify).toHaveBeenCalledWith(
        "Calendar requires interactive mode",
        "error"
      );
    });

    test("notifies selection when slot is selected", async () => {
      const api = createMockExtensionAPI();
      
      const extensionModule = await import("../../pi-extension/index.ts");
      extensionModule.default(api as any);
      
      const command = api._registeredCommands.get("calendar");
      const ctx = {
        hasUI: true,
        ui: {
          notify: mock(() => {}),
          custom: mock(async (factory: Function) => {
            // Execute the factory to cover those lines
            const theme = createMockTheme();
            const tui = { requestRender: mock(() => {}) };
            let result: any;
            const component = factory(tui, theme, (r: any) => { result = r; });
            
            // Test render and invalidate
            component.render(120);
            component.invalidate();
            
            // Test handleInput triggers requestRender
            component.handleInput("j");
            expect(tui.requestRender).toHaveBeenCalled();
            
            // Simulate selection via Enter
            component.handleInput("\r");
            return result;
          }),
        },
      };
      
      await command.handler("", ctx);
      
      // Should notify with selected slot
      expect(ctx.ui.notify).toHaveBeenCalled();
      const call = (ctx.ui.notify as any).mock.calls[0];
      expect(call[0]).toMatch(/Selected:/);
      expect(call[1]).toBe("info");
    });

    test("does not notify when cancelled", async () => {
      const api = createMockExtensionAPI();
      
      const extensionModule = await import("../../pi-extension/index.ts");
      extensionModule.default(api as any);
      
      const command = api._registeredCommands.get("calendar");
      const ctx = {
        hasUI: true,
        ui: {
          notify: mock(() => {}),
          custom: mock(async () => ({
            action: "cancelled",
          })),
        },
      };
      
      await command.handler("", ctx);
      
      // notify should not have been called (no selection)
      expect(ctx.ui.notify).not.toHaveBeenCalled();
    });
  });

  describe("session_start Event", () => {
    test("sets status icon when UI available", async () => {
      const api = createMockExtensionAPI();
      
      const extensionModule = await import("../../pi-extension/index.ts");
      extensionModule.default(api as any);
      
      const handlers = api._eventHandlers.get("session_start");
      expect(handlers).toBeDefined();
      expect(handlers!.length).toBeGreaterThan(0);
      
      const ctx = {
        hasUI: true,
        ui: {
          setStatus: mock(() => {}),
        },
      };
      
      await handlers![0]({}, ctx);
      
      expect(ctx.ui.setStatus).toHaveBeenCalledWith("pi-canvas", "📅");
    });

    test("does not set status when no UI", async () => {
      const api = createMockExtensionAPI();
      
      const extensionModule = await import("../../pi-extension/index.ts");
      extensionModule.default(api as any);
      
      const handlers = api._eventHandlers.get("session_start");
      
      const ctx = {
        hasUI: false,
        ui: {
          setStatus: mock(() => {}),
        },
      };
      
      await handlers![0]({}, ctx);
      
      expect(ctx.ui.setStatus).not.toHaveBeenCalled();
    });
  });
});
