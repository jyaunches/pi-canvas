/**
 * BDD-style tests for missing behavioral scenarios
 * Focus on contracts and user-visible behavior
 */

import { describe, test, expect, mock, beforeEach } from "bun:test";

// Mock theme - returns text with markers so we can detect styling
function createMockTheme() {
  return {
    fg: (color: string, text: string) => `[fg:${color}]${text}[/fg]`,
    bg: (color: string, text: string) => `[bg:${color}]${text}[/bg]`,
    bold: (text: string) => `[bold]${text}[/bold]`,
    dim: (text: string) => `[dim]${text}[/dim]`,
    italic: (text: string) => text,
    underline: (text: string) => text,
  };
}

function createMockTUI() {
  return { requestRender: mock(() => {}) };
}

function createMockExtensionAPI() {
  const registeredTools = new Map<string, any>();
  const registeredCommands = new Map<string, any>();
  const eventHandlers = new Map<string, Function[]>();

  return {
    registerTool: mock((tool: any) => registeredTools.set(tool.name, tool)),
    registerCommand: mock((name: string, options: any) => registeredCommands.set(name, options)),
    on: mock((event: string, handler: Function) => {
      if (!eventHandlers.has(event)) eventHandlers.set(event, []);
      eventHandlers.get(event)!.push(handler);
    }),
    _registeredTools: registeredTools,
    _registeredCommands: registeredCommands,
    _eventHandlers: eventHandlers,
  };
}

async function getCanvasTool(toolName: string) {
  const api = createMockExtensionAPI();
  const extensionModule = await import("../../pi-extension/index.ts");
  extensionModule.default(api as any);
  return api._registeredTools.get(toolName);
}

describe("Calendar: Today's date highlighting", () => {
  test("calendar shows week days with date headers", async () => {
    const calendarTool = await getCanvasTool("canvas_calendar");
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

    // Use wide render to see all columns
    const lines = capturedComponent.render(200);
    const output = lines.join("\n");

    // Calendar should show day headers with dates in M/D format
    // Week starts with Monday in this calendar
    expect(output).toMatch(/Mon \d{1,2}\/\d{1,2}/);
    expect(output).toMatch(/Tue \d{1,2}\/\d{1,2}/);
    expect(output).toMatch(/Wed \d{1,2}\/\d{1,2}/);
    
    // Should have accent coloring (for selected day)
    expect(output).toContain("[fg:accent]");
  });

  test("selected day uses accent color with selected background", async () => {
    const calendarTool = await getCanvasTool("canvas_calendar");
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

    const lines = capturedComponent.render(200);
    const output = lines.join("\n");

    // Selected day should have both selectedBg and accent
    expect(output).toContain("[bg:selectedBg]");
    expect(output).toContain("[fg:accent]");
  });

  test("non-selected days use muted color", async () => {
    const calendarTool = await getCanvasTool("canvas_calendar");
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

    const lines = capturedComponent.render(200);
    const output = lines.join("\n");

    // Should have muted days (non-selected, non-today)
    expect(output).toContain("[fg:muted]");
    
    // Count muted occurrences in header area - should have several
    const mutedCount = (output.match(/\[fg:muted\]/g) || []).length;
    expect(mutedCount).toBeGreaterThan(0);
  });
});

describe("Calendar: Event colors", () => {
  test("events should render with correct ANSI background colors", async () => {
    const calendarTool = await getCanvasTool("canvas_calendar");
    // Use a simple theme that doesn't interfere with ANSI codes
    const theme = {
      fg: (_: string, text: string) => text,
      bg: (_: string, text: string) => text,
      bold: (text: string) => text,
      dim: (text: string) => text,
      italic: (text: string) => text,
      underline: (text: string) => text,
    };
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

    // Create events with different colors for today
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);

    const makeEvent = (date: Date, hour: number, color: string, title: string) => {
      const start = new Date(date);
      start.setHours(hour, 0, 0, 0);
      const end = new Date(date);
      end.setHours(hour + 1, 0, 0, 0);
      return {
        id: `${color}-event`,
        title,
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        color,
      };
    };

    await calendarTool.execute("t1", {
      events: [
        makeEvent(today, 10, "blue", "Blue Meeting"),
        makeEvent(today, 12, "green", "Green Lunch"),
        makeEvent(tomorrow, 14, "red", "Red Alert"),
      ],
    }, undefined, ctx, undefined);

    const lines = capturedComponent.render(160);
    const output = lines.join("\n");

    // ANSI color codes for backgrounds
    expect(output).toContain("\x1b[44m"); // blue background
    expect(output).toContain("\x1b[42m"); // green background
    expect(output).toContain("\x1b[41m"); // red background
    expect(output).toContain("\x1b[0m");  // reset

    // Event titles should appear
    expect(output).toContain("Blue Meeting");
    expect(output).toContain("Green Lunch");
    expect(output).toContain("Red Alert");
  });

  test("all 6 event colors should be supported", async () => {
    const calendarTool = await getCanvasTool("canvas_calendar");
    const theme = {
      fg: (_: string, text: string) => text,
      bg: (_: string, text: string) => text,
      bold: (text: string) => text,
      dim: (text: string) => text,
      italic: (text: string) => text,
      underline: (text: string) => text,
    };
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

    const today = new Date();
    const colors = ["blue", "green", "yellow", "red", "magenta", "cyan"];
    const events = colors.map((color, i) => {
      const start = new Date(today);
      start.setHours(7 + i * 2, 0, 0, 0);
      const end = new Date(today);
      end.setHours(8 + i * 2, 0, 0, 0);
      return {
        id: `${color}-event`,
        title: `${color} event`,
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        color,
      };
    });

    await calendarTool.execute("t1", { events }, undefined, ctx, undefined);

    const lines = capturedComponent.render(160);
    const output = lines.join("\n");

    // All ANSI background codes should be present
    expect(output).toContain("\x1b[44m"); // blue
    expect(output).toContain("\x1b[42m"); // green
    expect(output).toContain("\x1b[43m"); // yellow
    expect(output).toContain("\x1b[41m"); // red
    expect(output).toContain("\x1b[45m"); // magenta
    expect(output).toContain("\x1b[46m"); // cyan
  });
});

describe("Calendar: LLM receives correct slot data", () => {
  test("selected slot has correct date format (YYYY-MM-DD)", async () => {
    const calendarTool = await getCanvasTool("canvas_calendar");
    const theme = createMockTheme();
    const tui = createMockTUI();
    let capturedResult: any;

    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          const component = factory(tui, theme, (r: any) => { capturedResult = r; });
          component.handleInput("\r"); // Enter to select
          return capturedResult;
        }),
      },
    };

    const toolResult = await calendarTool.execute("t1", {}, undefined, ctx, undefined);

    // Verify slot structure
    expect(toolResult.details.action).toBe("selected");
    expect(toolResult.details.slot).toBeDefined();
    expect(toolResult.details.slot.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(typeof toolResult.details.slot.hour).toBe("number");
    expect(toolResult.details.slot.hour).toBeGreaterThanOrEqual(6);
    expect(toolResult.details.slot.hour).toBeLessThan(22);
    expect(typeof toolResult.details.slot.minute).toBe("number");
  });

  test("navigating changes the selected slot", async () => {
    const calendarTool = await getCanvasTool("canvas_calendar");
    const theme = createMockTheme();
    const tui = createMockTUI();
    let capturedResult: any;

    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          const component = factory(tui, theme, (r: any) => { capturedResult = r; });
          
          // Navigate right (next day) and down (next hour)
          component.handleInput("l"); // right
          component.handleInput("j"); // down
          component.handleInput("\r"); // select
          
          return capturedResult;
        }),
      },
    };

    const result1 = await calendarTool.execute("t1", {}, undefined, ctx, undefined);
    const slot1 = result1.details.slot;

    // Do another selection without navigation
    const ctx2 = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          const component = factory(tui, theme, (r: any) => { capturedResult = r; });
          component.handleInput("\r"); // select immediately
          return capturedResult;
        }),
      },
    };

    const result2 = await calendarTool.execute("t1", {}, undefined, ctx2, undefined);
    const slot2 = result2.details.slot;

    // slot1 should be different (one day later, one hour later)
    // Note: exact comparison depends on starting position
    expect(slot1.hour).toBe(slot2.hour + 1); // one hour down
  });
});

describe("Document: Ctrl+U scrolls up", () => {
  test("Ctrl+U moves cursor up by ~10 lines", async () => {
    const documentTool = await getCanvasTool("canvas_document");
    const theme = createMockTheme();
    const tui = createMockTUI();
    let cursorPositions: number[] = [];

    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          let result: any;
          const component = factory(tui, theme, (r: any) => { result = r; });
          
          // Start at line 0, go down 20 lines
          for (let i = 0; i < 20; i++) {
            component.handleInput("j");
          }
          
          // Now Ctrl+U to go back up
          component.handleInput("\x15"); // Ctrl+U
          
          // Select to capture position
          component.handleInput("v");
          component.handleInput("\r");
          
          return result;
        }),
      },
    };

    const content = Array.from({ length: 50 }, (_, i) => `Line ${i + 1}`).join("\n");
    const toolResult = await documentTool.execute("t1", { content }, undefined, ctx, undefined);

    // After going down 20 and up ~10, should be around line 10
    expect(toolResult.details.selection.startOffset).toBeLessThan(15);
    expect(toolResult.details.selection.startOffset).toBeGreaterThan(5);
  });
});

describe("Document: LLM receives correct selection data", () => {
  test("selection includes correct text and offsets", async () => {
    const documentTool = await getCanvasTool("canvas_document");
    const theme = createMockTheme();
    const tui = createMockTUI();

    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          let result: any;
          const component = factory(tui, theme, (r: any) => { result = r; });
          
          // Go to line 3 (0-indexed: line 2)
          component.handleInput("j");
          component.handleInput("j");
          
          // Start selection at line 3
          component.handleInput("v");
          
          // Navigate to line 5 (0-indexed: line 4)
          component.handleInput("j");
          component.handleInput("j");
          
          // Press 'v' again to update selection end
          // NOTE: This is the current behavior - 'v' must be pressed again to extend selection
          // Navigation alone doesn't extend the selection (potential UX improvement)
          component.handleInput("v");
          
          // Confirm
          component.handleInput("\r");
          
          return result;
        }),
      },
    };

    const content = "Line 1\nLine 2\nLine 3\nLine 4\nLine 5\nLine 6";
    const toolResult = await documentTool.execute("t1", { content }, undefined, ctx, undefined);

    expect(toolResult.details.action).toBe("selected");
    expect(toolResult.details.selection).toBeDefined();
    expect(toolResult.details.selection.text).toBe("Line 3\nLine 4\nLine 5");
    expect(toolResult.details.selection.startOffset).toBe(2); // 0-indexed line 2
    expect(toolResult.details.selection.endOffset).toBe(4);   // 0-indexed line 4
  });

  test("closed document returns content", async () => {
    const documentTool = await getCanvasTool("canvas_document");
    const theme = createMockTheme();
    const tui = createMockTUI();

    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          let result: any;
          const component = factory(tui, theme, (r: any) => { result = r; });
          component.handleInput("\x1b"); // Escape to close
          return result;
        }),
      },
    };

    const content = "Hello\nWorld";
    const toolResult = await documentTool.execute("t1", { content }, undefined, ctx, undefined);

    expect(toolResult.details.action).toBe("closed");
  });
});

describe("Flight: Duration formatting", () => {
  test("duration shows hours and minutes correctly", async () => {
    const flightTool = await getCanvasTool("canvas_flights");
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
      flights: [
        {
          id: "1",
          airline: "Test Air",
          flightNumber: "TA 100",
          origin: { code: "AAA", name: "A Airport", city: "A City" },
          destination: { code: "BBB", name: "B Airport", city: "B City" },
          departureTime: "2025-01-08T10:00:00Z",
          arrivalTime: "2025-01-08T15:30:00Z",
          duration: 330, // 5h 30m
          price: 50000,
          currency: "USD",
          stops: 0,
        },
      ],
    }, undefined, ctx, undefined);

    const lines = capturedComponent.render(120);
    const output = lines.join("\n");

    expect(output).toContain("5h 30m");
  });

  test("duration with only hours shows correctly", async () => {
    const flightTool = await getCanvasTool("canvas_flights");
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
      flights: [
        {
          id: "1",
          airline: "Test Air",
          flightNumber: "TA 100",
          origin: { code: "AAA", name: "A Airport", city: "A City" },
          destination: { code: "BBB", name: "B Airport", city: "B City" },
          departureTime: "2025-01-08T10:00:00Z",
          arrivalTime: "2025-01-08T13:00:00Z",
          duration: 180, // exactly 3h
          price: 50000,
          currency: "USD",
          stops: 0,
        },
      ],
    }, undefined, ctx, undefined);

    const lines = capturedComponent.render(120);
    const output = lines.join("\n");

    expect(output).toContain("3h");
    expect(output).not.toContain("3h 0m"); // Should not show "0m"
  });

  test("duration with only minutes shows correctly", async () => {
    const flightTool = await getCanvasTool("canvas_flights");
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
      flights: [
        {
          id: "1",
          airline: "Test Air",
          flightNumber: "TA 100",
          origin: { code: "AAA", name: "A Airport", city: "A City" },
          destination: { code: "BBB", name: "B Airport", city: "B City" },
          departureTime: "2025-01-08T10:00:00Z",
          arrivalTime: "2025-01-08T10:45:00Z",
          duration: 45, // 45m only
          price: 50000,
          currency: "USD",
          stops: 0,
        },
      ],
    }, undefined, ctx, undefined);

    const lines = capturedComponent.render(120);
    const output = lines.join("\n");

    expect(output).toContain("45m");
    expect(output).not.toContain("0h"); // Should not show "0h"
  });
});

describe("Flight: Price formatting", () => {
  test("price in cents is formatted as dollars", async () => {
    const flightTool = await getCanvasTool("canvas_flights");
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
      flights: [
        {
          id: "1",
          airline: "Test Air",
          flightNumber: "TA 100",
          origin: { code: "AAA", name: "A Airport", city: "A City" },
          destination: { code: "BBB", name: "B Airport", city: "B City" },
          departureTime: "2025-01-08T10:00:00Z",
          arrivalTime: "2025-01-08T15:00:00Z",
          duration: 300,
          price: 45099, // $450.99 in cents
          currency: "USD",
          stops: 0,
        },
      ],
    }, undefined, ctx, undefined);

    const lines = capturedComponent.render(120);
    const output = lines.join("\n");

    // Should show $451 (rounded) not 45099
    expect(output).toMatch(/\$\d{3}/);
    expect(output).not.toContain("45099");
  });
});

describe("Flight: LLM receives correct flight data", () => {
  test("selected flight returns complete flight object", async () => {
    const flightTool = await getCanvasTool("canvas_flights");
    const theme = createMockTheme();
    const tui = createMockTUI();

    const flight = {
      id: "flight-123",
      airline: "United Airlines",
      flightNumber: "UA 456",
      origin: { code: "SFO", name: "San Francisco International", city: "San Francisco" },
      destination: { code: "JFK", name: "John F Kennedy", city: "New York" },
      departureTime: "2025-01-08T08:00:00Z",
      arrivalTime: "2025-01-08T16:30:00Z",
      duration: 330,
      price: 45000,
      currency: "USD",
      stops: 0,
      aircraft: "Boeing 737",
    };

    const ctx = {
      hasUI: true,
      ui: {
        custom: mock(async (factory: Function) => {
          let result: any;
          const component = factory(tui, theme, (r: any) => { result = r; });
          component.handleInput("\r"); // Select first flight
          return result;
        }),
      },
    };

    const toolResult = await flightTool.execute("t1", { flights: [flight] }, undefined, ctx, undefined);

    expect(toolResult.details.action).toBe("selected");
    expect(toolResult.details.flight).toEqual(flight);
  });

  test("multiple stops shows correct pluralization", async () => {
    const flightTool = await getCanvasTool("canvas_flights");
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
      flights: [
        {
          id: "1",
          airline: "Test",
          flightNumber: "T1",
          origin: { code: "A", name: "A", city: "A" },
          destination: { code: "B", name: "B", city: "B" },
          departureTime: "2025-01-08T10:00:00Z",
          arrivalTime: "2025-01-08T20:00:00Z",
          duration: 600,
          price: 30000,
          currency: "USD",
          stops: 2,
        },
      ],
    }, undefined, ctx, undefined);

    const lines = capturedComponent.render(120);
    const output = lines.join("\n");

    expect(output).toContain("2 stops"); // plural
    expect(output).not.toContain("2 stop "); // not singular
  });
});

describe("Flight: Time formatting", () => {
  test("departure and arrival times show in AM/PM format", async () => {
    const flightTool = await getCanvasTool("canvas_flights");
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
      flights: [
        {
          id: "1",
          airline: "Test Air",
          flightNumber: "TA 100",
          origin: { code: "AAA", name: "A", city: "A" },
          destination: { code: "BBB", name: "B", city: "B" },
          departureTime: "2025-01-08T08:30:00Z",
          arrivalTime: "2025-01-08T14:45:00Z",
          duration: 375,
          price: 50000,
          currency: "USD",
          stops: 0,
        },
      ],
    }, undefined, ctx, undefined);

    const lines = capturedComponent.render(120);
    const output = lines.join("\n");

    // Should contain AM/PM formatted times
    expect(output).toMatch(/\d{1,2}:\d{2}\s*(AM|PM)/i);
  });
});
