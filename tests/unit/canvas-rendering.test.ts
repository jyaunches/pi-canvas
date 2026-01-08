/**
 * Unit tests for Canvas rendering logic
 * Tests the render() and handleInput() methods of each canvas type
 */

import { describe, test, expect, mock, beforeEach } from "bun:test";

// Mock theme that returns text unchanged (for easier assertions)
function createMockTheme() {
  return {
    fg: (_color: string, text: string) => text,
    bg: (_color: string, text: string) => text,
    bold: (text: string) => text,
    dim: (text: string) => text,
    italic: (text: string) => text,
    underline: (text: string) => text,
  };
}

// Mock TUI
function createMockTUI() {
  return {
    requestRender: mock(() => {}),
  };
}

// Helper to get canvas component from extension
async function getCanvasFactory(toolName: string) {
  const api = createMockExtensionAPI();
  const extensionModule = await import("../../pi-extension/index.ts");
  extensionModule.default(api as any);
  return api._registeredTools.get(toolName);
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

describe("CalendarCanvas Rendering", () => {
  let calendarTool: any;
  
  beforeEach(async () => {
    calendarTool = await getCanvasFactory("canvas_calendar");
  });

  test("renders calendar with title", async () => {
    const theme = createMockTheme();
    const tui = createMockTUI();
    let capturedComponent: any;
    let result: any;
    
    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          capturedComponent = factory(tui, theme, (r: any) => { result = r; });
          return { action: "cancelled" };
        }),
      },
    };
    
    await calendarTool.execute("t1", { title: "My Calendar" }, undefined, ctx, undefined);
    
    const lines = capturedComponent.render(120);
    const output = lines.join("\n");
    
    expect(output).toContain("📅");
    expect(output).toContain("My Calendar");
  });

  test("renders day headers (Sun-Sat)", async () => {
    const theme = createMockTheme();
    const tui = createMockTUI();
    let capturedComponent: any;
    
    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          capturedComponent = factory(tui, theme, () => {});
          return { action: "cancelled" };
        }),
      },
    };
    
    await calendarTool.execute("t1", {}, undefined, ctx, undefined);
    
    const lines = capturedComponent.render(120);
    const output = lines.join("\n");
    
    expect(output).toMatch(/Sun|Mon|Tue|Wed|Thu|Fri|Sat/);
  });

  test("renders time slots (hours)", async () => {
    const theme = createMockTheme();
    const tui = createMockTUI();
    let capturedComponent: any;
    
    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          capturedComponent = factory(tui, theme, () => {});
          return { action: "cancelled" };
        }),
      },
    };
    
    await calendarTool.execute("t1", {}, undefined, ctx, undefined);
    
    const lines = capturedComponent.render(120);
    const output = lines.join("\n");
    
    // Should have hour markers
    expect(output).toContain(":00");
  });

  test("renders help text", async () => {
    const theme = createMockTheme();
    const tui = createMockTUI();
    let capturedComponent: any;
    
    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          capturedComponent = factory(tui, theme, () => {});
          return { action: "cancelled" };
        }),
      },
    };
    
    await calendarTool.execute("t1", {}, undefined, ctx, undefined);
    
    const lines = capturedComponent.render(120);
    const output = lines.join("\n");
    
    expect(output).toMatch(/navigate|Enter|Esc/i);
  });

  test("renders events when provided", async () => {
    const theme = createMockTheme();
    const tui = createMockTUI();
    let capturedComponent: any;
    
    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          capturedComponent = factory(tui, theme, () => {});
          return { action: "cancelled" };
        }),
      },
    };
    
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const startTime = new Date(tomorrow);
    startTime.setHours(10, 0, 0, 0);
    const endTime = new Date(tomorrow);
    endTime.setHours(11, 0, 0, 0);
    
    await calendarTool.execute("t1", {
      events: [{
        id: "1",
        title: "Team Meeting",
        startTime: startTime.toISOString(),
        endTime: endTime.toISOString(),
        color: "blue",
      }],
    }, undefined, ctx, undefined);
    
    const lines = capturedComponent.render(120);
    const output = lines.join("\n");
    
    // Event title should appear
    expect(output).toContain("Team Meeting");
  });
});

describe("CalendarCanvas Input Handling", () => {
  let calendarTool: any;
  
  beforeEach(async () => {
    calendarTool = await getCanvasFactory("canvas_calendar");
  });

  test("Escape key cancels", async () => {
    const theme = createMockTheme();
    const tui = createMockTUI();
    let capturedComponent: any;
    let result: any;
    
    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          capturedComponent = factory(tui, theme, (r: any) => { result = r; });
          // Simulate escape key
          capturedComponent.handleInput("\x1b");
          return result;
        }),
      },
    };
    
    const toolResult = await calendarTool.execute("t1", {}, undefined, ctx, undefined);
    
    expect(toolResult.content[0].text).toContain("cancelled");
  });

  test("q key cancels", async () => {
    const theme = createMockTheme();
    const tui = createMockTUI();
    let capturedComponent: any;
    let result: any;
    
    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          capturedComponent = factory(tui, theme, (r: any) => { result = r; });
          capturedComponent.handleInput("q");
          return result;
        }),
      },
    };
    
    const toolResult = await calendarTool.execute("t1", {}, undefined, ctx, undefined);
    
    expect(toolResult.content[0].text).toContain("cancelled");
  });

  test("Enter key selects time slot", async () => {
    const theme = createMockTheme();
    const tui = createMockTUI();
    let capturedComponent: any;
    let result: any;
    
    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          capturedComponent = factory(tui, theme, (r: any) => { result = r; });
          capturedComponent.handleInput("\r"); // Enter key
          return result;
        }),
      },
    };
    
    const toolResult = await calendarTool.execute("t1", {}, undefined, ctx, undefined);
    
    expect(toolResult.content[0].text).toContain("Selected time slot");
    expect(toolResult.details.action).toBe("selected");
    expect(toolResult.details.slot).toBeDefined();
  });

  test("arrow keys navigate", async () => {
    const theme = createMockTheme();
    const tui = createMockTUI();
    let capturedComponent: any;
    let result: any;
    
    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          capturedComponent = factory(tui, theme, (r: any) => { result = r; });
          
          // Navigate right then down
          capturedComponent.handleInput("\x1b[C"); // Right arrow
          capturedComponent.handleInput("\x1b[B"); // Down arrow
          
          // Then select
          capturedComponent.handleInput("\r");
          return result;
        }),
      },
    };
    
    const toolResult = await calendarTool.execute("t1", {}, undefined, ctx, undefined);
    
    expect(toolResult.details.action).toBe("selected");
  });

  test("vim keys (hjkl) navigate", async () => {
    const theme = createMockTheme();
    const tui = createMockTUI();
    let capturedComponent: any;
    
    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          capturedComponent = factory(tui, theme, () => {});
          
          // Render initial state
          capturedComponent.render(120);
          
          // Navigate with vim keys
          capturedComponent.handleInput("l"); // right
          capturedComponent.handleInput("j"); // down
          capturedComponent.handleInput("h"); // left
          capturedComponent.handleInput("k"); // up
          
          return { action: "cancelled" };
        }),
      },
    };
    
    await calendarTool.execute("t1", {}, undefined, ctx, undefined);
    
    // Should have triggered re-renders
    expect(tui.requestRender).toHaveBeenCalled();
  });

  test("n/p keys change week", async () => {
    const theme = createMockTheme();
    const tui = createMockTUI();
    let capturedComponent: any;
    
    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          capturedComponent = factory(tui, theme, () => {});
          
          const initialRender = capturedComponent.render(120).join("\n");
          
          // Go to next week
          capturedComponent.handleInput("n");
          const nextWeekRender = capturedComponent.render(120).join("\n");
          
          // Go to previous week
          capturedComponent.handleInput("p");
          capturedComponent.handleInput("p");
          const prevWeekRender = capturedComponent.render(120).join("\n");
          
          return { action: "cancelled" };
        }),
      },
    };
    
    await calendarTool.execute("t1", {}, undefined, ctx, undefined);
    
    expect(tui.requestRender).toHaveBeenCalled();
  });

  test("t key returns to today", async () => {
    const theme = createMockTheme();
    const tui = createMockTUI();
    let capturedComponent: any;
    
    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          capturedComponent = factory(tui, theme, () => {});
          
          // Go to next week
          capturedComponent.handleInput("n");
          capturedComponent.handleInput("n");
          
          // Return to today
          capturedComponent.handleInput("t");
          
          return { action: "cancelled" };
        }),
      },
    };
    
    await calendarTool.execute("t1", {}, undefined, ctx, undefined);
    
    expect(tui.requestRender).toHaveBeenCalled();
  });
});

describe("DocumentCanvas Rendering", () => {
  let documentTool: any;
  
  beforeEach(async () => {
    documentTool = await getCanvasFactory("canvas_document");
  });

  test("renders document with title", async () => {
    const theme = createMockTheme();
    const tui = createMockTUI();
    let capturedComponent: any;
    
    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          capturedComponent = factory(tui, theme, () => {});
          return { action: "closed" };
        }),
      },
    };
    
    await documentTool.execute("t1", {
      content: "Hello World",
      title: "Test Document",
    }, undefined, ctx, undefined);
    
    const lines = capturedComponent.render(120);
    const output = lines.join("\n");
    
    expect(output).toContain("📄");
    expect(output).toContain("Test Document");
  });

  test("renders document content", async () => {
    const theme = createMockTheme();
    const tui = createMockTUI();
    let capturedComponent: any;
    
    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          capturedComponent = factory(tui, theme, () => {});
          return { action: "closed" };
        }),
      },
    };
    
    await documentTool.execute("t1", {
      content: "Line 1\nLine 2\nLine 3",
      title: "Test",
    }, undefined, ctx, undefined);
    
    const lines = capturedComponent.render(120);
    const output = lines.join("\n");
    
    expect(output).toContain("Line 1");
    expect(output).toContain("Line 2");
    expect(output).toContain("Line 3");
  });

  test("renders line numbers", async () => {
    const theme = createMockTheme();
    const tui = createMockTUI();
    let capturedComponent: any;
    
    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          capturedComponent = factory(tui, theme, () => {});
          return { action: "closed" };
        }),
      },
    };
    
    await documentTool.execute("t1", {
      content: "A\nB\nC",
    }, undefined, ctx, undefined);
    
    const lines = capturedComponent.render(120);
    const output = lines.join("\n");
    
    // Should have line numbers
    expect(output).toMatch(/\d+/);
  });
});

describe("DocumentCanvas Input Handling", () => {
  let documentTool: any;
  
  beforeEach(async () => {
    documentTool = await getCanvasFactory("canvas_document");
  });

  test("Escape closes document", async () => {
    const theme = createMockTheme();
    const tui = createMockTUI();
    let result: any;
    
    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          const component = factory(tui, theme, (r: any) => { result = r; });
          component.handleInput("\x1b");
          return result;
        }),
      },
    };
    
    const toolResult = await documentTool.execute("t1", {
      content: "Test",
    }, undefined, ctx, undefined);
    
    expect(toolResult.content[0].text).toContain("closed");
  });

  test("v key starts selection", async () => {
    const theme = createMockTheme();
    const tui = createMockTUI();
    let capturedComponent: any;
    
    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          capturedComponent = factory(tui, theme, () => {});
          
          // Start selection
          capturedComponent.handleInput("v");
          
          return { action: "closed" };
        }),
      },
    };
    
    await documentTool.execute("t1", { content: "Test" }, undefined, ctx, undefined);
    
    expect(tui.requestRender).toHaveBeenCalled();
  });

  test("Enter confirms selection", async () => {
    const theme = createMockTheme();
    const tui = createMockTUI();
    let result: any;
    
    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          const component = factory(tui, theme, (r: any) => { result = r; });
          
          // Start selection
          component.handleInput("v");
          // Move down
          component.handleInput("j");
          // Confirm
          component.handleInput("\r");
          
          return result;
        }),
      },
    };
    
    const toolResult = await documentTool.execute("t1", {
      content: "Line 1\nLine 2\nLine 3",
    }, undefined, ctx, undefined);
    
    expect(toolResult.content[0].text).toContain("Selected text");
    expect(toolResult.details.selection).toBeDefined();
  });

  test("Ctrl+D scrolls down", async () => {
    const theme = createMockTheme();
    const tui = createMockTUI();
    let capturedComponent: any;
    
    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          capturedComponent = factory(tui, theme, () => {});
          
          // Scroll down
          capturedComponent.handleInput("\x04"); // Ctrl+D
          
          return { action: "closed" };
        }),
      },
    };
    
    // Create content with many lines
    const content = Array.from({ length: 50 }, (_, i) => `Line ${i + 1}`).join("\n");
    
    await documentTool.execute("t1", { content }, undefined, ctx, undefined);
    
    expect(tui.requestRender).toHaveBeenCalled();
  });
});

describe("FlightCanvas Rendering", () => {
  let flightTool: any;
  
  beforeEach(async () => {
    flightTool = await getCanvasFactory("canvas_flights");
  });

  test("renders flight list with title", async () => {
    const theme = createMockTheme();
    const tui = createMockTUI();
    let capturedComponent: any;
    
    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          capturedComponent = factory(tui, theme, () => {});
          return { action: "cancelled" };
        }),
      },
    };
    
    await flightTool.execute("t1", {
      title: "SFO to JFK",
      flights: [],
    }, undefined, ctx, undefined);
    
    const lines = capturedComponent.render(120);
    const output = lines.join("\n");
    
    expect(output).toContain("✈");
    expect(output).toContain("SFO to JFK");
  });

  test("renders empty state", async () => {
    const theme = createMockTheme();
    const tui = createMockTUI();
    let capturedComponent: any;
    
    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          capturedComponent = factory(tui, theme, () => {});
          return { action: "cancelled" };
        }),
      },
    };
    
    await flightTool.execute("t1", { flights: [] }, undefined, ctx, undefined);
    
    const lines = capturedComponent.render(120);
    const output = lines.join("\n");
    
    expect(output.toLowerCase()).toContain("no flights");
  });

  test("renders flight details", async () => {
    const theme = createMockTheme();
    const tui = createMockTUI();
    let capturedComponent: any;
    
    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          capturedComponent = factory(tui, theme, () => {});
          return { action: "cancelled" };
        }),
      },
    };
    
    await flightTool.execute("t1", {
      flights: [{
        id: "1",
        airline: "United Airlines",
        flightNumber: "UA 123",
        origin: { code: "SFO", name: "San Francisco", city: "San Francisco" },
        destination: { code: "JFK", name: "JFK International", city: "New York" },
        departureTime: "2025-01-08T10:00:00Z",
        arrivalTime: "2025-01-08T18:30:00Z",
        duration: 330,
        price: 45000,
        currency: "USD",
        stops: 0,
        aircraft: "Boeing 737",
      }],
    }, undefined, ctx, undefined);
    
    const lines = capturedComponent.render(120);
    const output = lines.join("\n");
    
    expect(output).toContain("United Airlines");
    expect(output).toContain("UA 123");
    expect(output).toContain("SFO");
    expect(output).toContain("JFK");
    expect(output).toMatch(/\$\d+/); // Price
    expect(output).toMatch(/Nonstop/i);
  });

  test("renders stops correctly", async () => {
    const theme = createMockTheme();
    const tui = createMockTUI();
    let capturedComponent: any;
    
    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          capturedComponent = factory(tui, theme, () => {});
          return { action: "cancelled" };
        }),
      },
    };
    
    await flightTool.execute("t1", {
      flights: [{
        id: "1",
        airline: "Delta",
        flightNumber: "DL 456",
        origin: { code: "LAX", name: "Los Angeles", city: "Los Angeles" },
        destination: { code: "BOS", name: "Boston Logan", city: "Boston" },
        departureTime: "2025-01-08T08:00:00Z",
        arrivalTime: "2025-01-08T20:00:00Z",
        duration: 420,
        price: 35000,
        currency: "USD",
        stops: 1,
      }],
    }, undefined, ctx, undefined);
    
    const lines = capturedComponent.render(120);
    const output = lines.join("\n");
    
    expect(output).toContain("1 stop");
  });
});

describe("FlightCanvas Input Handling", () => {
  let flightTool: any;
  
  beforeEach(async () => {
    flightTool = await getCanvasFactory("canvas_flights");
  });

  test("Enter selects flight", async () => {
    const theme = createMockTheme();
    const tui = createMockTUI();
    let result: any;
    
    const flight = {
      id: "1",
      airline: "United",
      flightNumber: "UA 123",
      origin: { code: "SFO", name: "SFO", city: "SF" },
      destination: { code: "JFK", name: "JFK", city: "NY" },
      departureTime: "2025-01-08T10:00:00Z",
      arrivalTime: "2025-01-08T18:00:00Z",
      duration: 300,
      price: 40000,
      currency: "USD",
      stops: 0,
    };
    
    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          const component = factory(tui, theme, (r: any) => { result = r; });
          component.handleInput("\r");
          return result;
        }),
      },
    };
    
    const toolResult = await flightTool.execute("t1", {
      flights: [flight],
    }, undefined, ctx, undefined);
    
    expect(toolResult.content[0].text).toContain("Selected flight");
    expect(toolResult.details.flight.id).toBe("1");
  });

  test("arrow keys navigate flights", async () => {
    const theme = createMockTheme();
    const tui = createMockTUI();
    let result: any;
    
    const flights = [
      {
        id: "1", airline: "United", flightNumber: "UA 1",
        origin: { code: "SFO", name: "SFO", city: "SF" },
        destination: { code: "JFK", name: "JFK", city: "NY" },
        departureTime: "2025-01-08T10:00:00Z",
        arrivalTime: "2025-01-08T18:00:00Z",
        duration: 300, price: 40000, currency: "USD", stops: 0,
      },
      {
        id: "2", airline: "Delta", flightNumber: "DL 2",
        origin: { code: "SFO", name: "SFO", city: "SF" },
        destination: { code: "JFK", name: "JFK", city: "NY" },
        departureTime: "2025-01-08T12:00:00Z",
        arrivalTime: "2025-01-08T20:00:00Z",
        duration: 300, price: 35000, currency: "USD", stops: 0,
      },
    ];
    
    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          const component = factory(tui, theme, (r: any) => { result = r; });
          // Navigate down to second flight
          component.handleInput("\x1b[B"); // Down arrow
          component.handleInput("\r"); // Select
          return result;
        }),
      },
    };
    
    const toolResult = await flightTool.execute("t1", { flights }, undefined, ctx, undefined);
    
    // Should have selected the second flight
    expect(toolResult.details.flight.id).toBe("2");
  });

  test("Escape cancels selection", async () => {
    const theme = createMockTheme();
    const tui = createMockTUI();
    let result: any;
    
    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          const component = factory(tui, theme, (r: any) => { result = r; });
          component.handleInput("\x1b");
          return result;
        }),
      },
    };
    
    const toolResult = await flightTool.execute("t1", {
      flights: [{
        id: "1", airline: "United", flightNumber: "UA 1",
        origin: { code: "SFO", name: "SFO", city: "SF" },
        destination: { code: "JFK", name: "JFK", city: "NY" },
        departureTime: "2025-01-08T10:00:00Z",
        arrivalTime: "2025-01-08T18:00:00Z",
        duration: 300, price: 40000, currency: "USD", stops: 0,
      }],
    }, undefined, ctx, undefined);
    
    expect(toolResult.content[0].text).toContain("cancelled");
  });
});
