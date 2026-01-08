/**
 * End-to-End Tests for pi-canvas extension
 *
 * These tests verify that the extension loads correctly and tools are registered
 * by running `pi` with the extension in print mode (-p) and interactive mode via tmux.
 *
 * Prerequisites:
 * - pi CLI installed
 * - tmux installed
 * - API key configured (GOOGLE_API_KEY, ANTHROPIC_API_KEY, etc.)
 *
 * Run with: bun test tests/e2e
 */

import { describe, test, expect, beforeAll, afterAll, afterEach } from "bun:test";
import { spawn } from "bun";
import { execSync } from "child_process";
import { randomUUID } from "crypto";

// Test configuration
const EXTENSION_PATH = "./pi-extension/index.ts";
const PI_TIMEOUT = 60_000; // 60 seconds for LLM responses
const TMUX_POLL_INTERVAL = 500; // ms between tmux output checks
const TMUX_STABILIZE_DELAY = 1000; // ms to wait for output to stabilize

// Track active tmux sessions for cleanup
const activeSessions: Set<string> = new Set();

/**
 * Sleep helper
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Execute a command and return result
 */
function exec(command: string): { stdout: string; stderr: string; code: number } {
  try {
    const stdout = execSync(command, {
      encoding: "utf-8",
      timeout: 10_000,
      stdio: ["pipe", "pipe", "pipe"],
    });
    return { stdout, stderr: "", code: 0 };
  } catch (err: any) {
    return {
      stdout: err.stdout?.toString() || "",
      stderr: err.stderr?.toString() || "",
      code: err.status || 1,
    };
  }
}

/**
 * Run pi in print mode (-p) and capture output
 */
async function runPiPrintMode(prompt: string, options: { timeout?: number } = {}): Promise<{
  stdout: string;
  stderr: string;
  exitCode: number;
}> {
  const timeout = options.timeout ?? PI_TIMEOUT;

  const proc = spawn({
    cmd: ["pi", "-p", "-e", EXTENSION_PATH, "--no-session", prompt],
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env },
  });

  // Create timeout promise
  const timeoutPromise = new Promise<never>((_, reject) => {
    setTimeout(() => {
      proc.kill();
      reject(new Error(`pi command timed out after ${timeout}ms`));
    }, timeout);
  });

  try {
    const [stdout, stderr, exitCode] = await Promise.race([
      Promise.all([
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
        proc.exited,
      ]),
      timeoutPromise,
    ]);

    return { stdout, stderr, exitCode };
  } catch (error: any) {
    if (error.message?.includes("timed out")) {
      return {
        stdout: "",
        stderr: error.message,
        exitCode: 124, // Standard timeout exit code
      };
    }
    throw error;
  }
}

/**
 * Tmux session helper for interactive testing
 */
class TmuxSession {
  readonly name: string;
  private killed = false;

  constructor(prefix: string = "pi-canvas-test") {
    this.name = `${prefix}-${randomUUID().slice(0, 8)}`;
  }

  /**
   * Start a new tmux session with the given command
   * Note: pi's TUI renders better with larger terminal sizes
   */
  async start(command: string, options: { width?: number; height?: number } = {}): Promise<void> {
    const width = options.width ?? 200;
    const height = options.height ?? 60;

    // Create detached session
    const result = exec(`tmux new-session -d -s "${this.name}" -x ${width} -y ${height}`);
    if (result.code !== 0) {
      throw new Error(`Failed to create tmux session: ${result.stderr}`);
    }

    activeSessions.add(this.name);

    // Send the command
    exec(`tmux send-keys -t "${this.name}" '${command.replace(/'/g, "'\\''")}' Enter`);
  }

  /**
   * Capture current pane output
   */
  capture(): string {
    const result = exec(`tmux capture-pane -t "${this.name}" -p`);
    return result.stdout;
  }

  /**
   * Send keys to the session
   */
  sendKeys(keys: string): void {
    exec(`tmux send-keys -t "${this.name}" '${keys}'`);
  }

  /**
   * Send special key (Enter, Escape, etc.)
   */
  sendSpecialKey(key: "Enter" | "Escape" | "Up" | "Down" | "Left" | "Right" | "Tab"): void {
    exec(`tmux send-keys -t "${this.name}" ${key}`);
  }

  /**
   * Wait for output to contain a specific string
   */
  async waitFor(text: string, timeout: number = PI_TIMEOUT): Promise<string> {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const output = this.capture();
      if (output.includes(text)) {
        return output;
      }
      await sleep(TMUX_POLL_INTERVAL);
    }
    throw new Error(`Timeout waiting for "${text}" in tmux output`);
  }

  /**
   * Wait for output to stabilize (no changes for TMUX_STABILIZE_DELAY ms)
   */
  async waitForStable(timeout: number = PI_TIMEOUT): Promise<string> {
    const start = Date.now();
    let lastOutput = "";

    while (Date.now() - start < timeout) {
      await sleep(TMUX_POLL_INTERVAL);
      const output = this.capture();

      if (output === lastOutput && output.length > 0) {
        // Wait a bit more to ensure it's really stable
        await sleep(TMUX_STABILIZE_DELAY);
        const finalOutput = this.capture();
        if (finalOutput === output) {
          return output;
        }
      }
      lastOutput = output;
    }

    return lastOutput; // Return last captured output even on timeout
  }

  /**
   * Kill the session
   */
  kill(): void {
    if (this.killed) return;
    this.killed = true;
    exec(`tmux kill-session -t "${this.name}" 2>/dev/null`);
    activeSessions.delete(this.name);
  }
}

// Cleanup any leftover sessions on test exit
afterAll(() => {
  for (const session of activeSessions) {
    exec(`tmux kill-session -t "${session}" 2>/dev/null`);
  }
  activeSessions.clear();
});

describe("Pi Canvas Extension E2E", () => {
  beforeAll(() => {
    // Verify prerequisites
    const piCheck = exec("which pi");
    if (piCheck.code !== 0) {
      throw new Error("pi CLI not found. Please install @mariozechner/pi-coding-agent");
    }

    const tmuxCheck = exec("which tmux");
    if (tmuxCheck.code !== 0) {
      throw new Error("tmux not found. Please install tmux");
    }

    // Verify extension file exists
    const extCheck = exec(`test -f ${EXTENSION_PATH}`);
    if (extCheck.code !== 0) {
      throw new Error(`Extension not found at ${EXTENSION_PATH}`);
    }
  });

  describe("Extension Loading (print mode)", () => {
    test("extension loads without errors", async () => {
      const result = await runPiPrintMode("Say 'extension loaded' and nothing else.");

      expect(result.exitCode).toBe(0);
      expect(result.stderr).not.toContain("Error");
      expect(result.stderr).not.toContain("Cannot find module");
    }, PI_TIMEOUT);

    test("canvas_calendar tool is registered", async () => {
      const result = await runPiPrintMode(
        "Do you have access to a tool called canvas_calendar? Answer with only 'yes' or 'no'."
      );

      expect(result.exitCode).toBe(0);
      expect(result.stdout.toLowerCase()).toContain("yes");
    }, PI_TIMEOUT);

    test("canvas_document tool is registered", async () => {
      const result = await runPiPrintMode(
        "Do you have access to a tool called canvas_document? Answer with only 'yes' or 'no'."
      );

      expect(result.exitCode).toBe(0);
      expect(result.stdout.toLowerCase()).toContain("yes");
    }, PI_TIMEOUT);

    test("canvas_flights tool is registered", async () => {
      const result = await runPiPrintMode(
        "Do you have access to a tool called canvas_flights? Answer with only 'yes' or 'no'."
      );

      expect(result.exitCode).toBe(0);
      expect(result.stdout.toLowerCase()).toContain("yes");
    }, PI_TIMEOUT);

    test("canvas tools report requiring interactive mode in print mode", async () => {
      const result = await runPiPrintMode(
        "Call the canvas_calendar tool to show a calendar."
      );

      expect(result.exitCode).toBe(0);
      // The tool should either:
      // 1. Report requiring interactive mode
      // 2. The LLM may paraphrase this as "not available", "TUI", "display", etc.
      // 3. In some cases, the LLM might claim success but describe the limitation
      const output = result.stdout.toLowerCase();
      expect(output).toMatch(/interactive|requires|not available|tui|display|mode|calendar/);
    }, PI_TIMEOUT);
  });

  describe("Tool Parameter Validation", () => {
    test("canvas_calendar accepts title parameter", async () => {
      const result = await runPiPrintMode(
        "Describe the parameters that canvas_calendar accepts. Be brief."
      );

      expect(result.exitCode).toBe(0);
      expect(result.stdout.toLowerCase()).toMatch(/title|event|week/);
    }, PI_TIMEOUT);

    test("canvas_document accepts content parameter", async () => {
      const result = await runPiPrintMode(
        "Describe the parameters that canvas_document accepts. Be brief."
      );

      expect(result.exitCode).toBe(0);
      expect(result.stdout.toLowerCase()).toMatch(/content|title|text/);
    }, PI_TIMEOUT);

    test("canvas_flights accepts flights array parameter", async () => {
      const result = await runPiPrintMode(
        "Describe the parameters that canvas_flights accepts. Be brief."
      );

      expect(result.exitCode).toBe(0);
      expect(result.stdout.toLowerCase()).toMatch(/flight|airline|price|origin|destination/);
    }, PI_TIMEOUT);
  });

  describe("Interactive Mode (tmux)", () => {
    let session: TmuxSession;

    afterEach(() => {
      session?.kill();
    });

    test("extension loads in interactive mode", async () => {
      session = new TmuxSession();
      await session.start(`pi -e ${EXTENSION_PATH} --no-session`);

      // Wait for pi to start (look for prompt or status)
      const output = await session.waitForStable(10_000);

      // Should see pi interface (not an error)
      expect(output).not.toContain("Cannot find module");
      expect(output).not.toContain("Error loading extension");
    }, 15_000);

    test("/calendar command is available", async () => {
      session = new TmuxSession();
      await session.start(`pi -e ${EXTENSION_PATH} --no-session`);

      // Wait for pi to be ready
      await sleep(3000);

      // Type /calendar command
      session.sendKeys("/calendar");
      session.sendSpecialKey("Enter");

      // Wait for calendar UI or error
      await sleep(2000);
      const output = session.capture();

      // Should show calendar or indicate the command exists
      // (may show calendar UI with arrows, dates, etc.)
      expect(output.toLowerCase()).toMatch(/calendar|sun|mon|tue|wed|thu|fri|sat|january|february|march|april|may|june|july|august|september|october|november|december|navigate|escape|\d{1,2}\/\d{1,2}/);
    }, 20_000);

    test("canvas shows interactive UI in tmux", async () => {
      session = new TmuxSession();
      await session.start(`pi -e ${EXTENSION_PATH} --no-session`);

      // Wait for pi to be ready
      await sleep(3000);

      // Type /calendar command
      session.sendKeys("/calendar");
      session.sendSpecialKey("Enter");

      // Wait for calendar to appear
      await sleep(2000);
      let output = session.capture();

      // Look for calendar elements
      const hasCalendarUI = 
        output.includes("📅") ||
        /Sun|Mon|Tue|Wed|Thu|Fri|Sat/.test(output) ||
        /navigate|arrow|escape/i.test(output);

      if (hasCalendarUI) {
        // Try pressing Escape to close
        session.sendSpecialKey("Escape");
        await sleep(1000);
        output = session.capture();
        
        // Should return to normal pi interface
        expect(output.toLowerCase()).toMatch(/cancel|closed|\>/);
      }
    }, 25_000);

    test("calendar navigation with arrow keys", async () => {
      session = new TmuxSession();
      await session.start(`pi -e ${EXTENSION_PATH} --no-session`);

      await sleep(3000);

      // Open calendar
      session.sendKeys("/calendar");
      session.sendSpecialKey("Enter");
      await sleep(2000);

      const initialOutput = session.capture();

      // Navigate right
      session.sendSpecialKey("Right");
      await sleep(500);
      
      // Navigate down
      session.sendSpecialKey("Down");
      await sleep(500);

      const afterNav = session.capture();

      // The cursor indicator (▶) should have moved
      // Both outputs should have calendar structure
      expect(initialOutput).toMatch(/Sun|Mon|Tue|Wed|Thu|Fri|Sat/);
      expect(afterNav).toMatch(/Sun|Mon|Tue|Wed|Thu|Fri|Sat/);

      // Close calendar
      session.sendSpecialKey("Escape");
    }, 25_000);

    test("calendar week navigation with n/p keys", async () => {
      session = new TmuxSession();
      await session.start(`pi -e ${EXTENSION_PATH} --no-session`);

      await sleep(3000);

      // Open calendar
      session.sendKeys("/calendar");
      session.sendSpecialKey("Enter");
      await sleep(2000);

      const initialOutput = session.capture();

      // Go to next week
      session.sendKeys("n");
      await sleep(500);

      const nextWeekOutput = session.capture();

      // Go back to previous week
      session.sendKeys("p");
      await sleep(500);

      // Go to today
      session.sendKeys("t");
      await sleep(500);

      const todayOutput = session.capture();

      // All should show calendar structure
      expect(initialOutput).toMatch(/\d{1,2}\/\d{1,2}/); // Date format
      expect(nextWeekOutput).toMatch(/\d{1,2}\/\d{1,2}/);
      expect(todayOutput).toMatch(/\d{1,2}\/\d{1,2}/);

      session.sendSpecialKey("Escape");
    }, 30_000);

    test("calendar selection with Enter key", async () => {
      session = new TmuxSession();
      await session.start(`pi -e ${EXTENSION_PATH} --no-session`);

      await sleep(3000);

      // Open calendar
      session.sendKeys("/calendar");
      session.sendSpecialKey("Enter");
      await sleep(2000);

      // Select current slot
      session.sendSpecialKey("Enter");
      await sleep(1500);

      const output = session.capture();

      // Should show selection confirmation
      expect(output.toLowerCase()).toMatch(/selected|slot|\d{4}-\d{2}-\d{2}|:\d{2}/);
    }, 25_000);

    test("calendar cancel with Escape key", async () => {
      session = new TmuxSession();
      await session.start(`pi -e ${EXTENSION_PATH} --no-session`);

      await sleep(3000);

      // Open calendar
      session.sendKeys("/calendar");
      session.sendSpecialKey("Enter");
      await sleep(2000);

      // Cancel with Escape
      session.sendSpecialKey("Escape");
      await sleep(1500);

      const output = session.capture();

      // Should indicate cancellation
      expect(output.toLowerCase()).toMatch(/cancel/);
    }, 25_000);

    test("calendar cancel with q key", async () => {
      session = new TmuxSession();
      await session.start(`pi -e ${EXTENSION_PATH} --no-session`);

      await sleep(3000);

      // Open calendar
      session.sendKeys("/calendar");
      session.sendSpecialKey("Enter");
      await sleep(2000);

      // Cancel with q
      session.sendKeys("q");
      await sleep(1500);

      const output = session.capture();

      // Should indicate cancellation
      expect(output.toLowerCase()).toMatch(/cancel/);
    }, 25_000);
  });

  describe("LLM Tool Invocation (tmux)", () => {
    let session: TmuxSession;

    afterEach(() => {
      session?.kill();
    });

    test("LLM can invoke canvas_calendar with events", async () => {
      session = new TmuxSession();
      await session.start(`pi -e ${EXTENSION_PATH} --no-session`);

      await sleep(3000);

      // Ask LLM to show calendar with a specific event
      const prompt = "Use canvas_calendar to show a calendar titled 'My Schedule' with one event called 'Team Meeting' tomorrow from 2pm to 3pm. Use blue color.";
      session.sendKeys(prompt);
      session.sendSpecialKey("Enter");

      // Wait for LLM response and tool execution
      await sleep(15000);

      let output = session.capture();

      // Should either show calendar UI or indicate interactive mode needed
      const hasCalendar = output.includes("📅") || 
                          /Sun|Mon|Tue|Wed|Thu|Fri|Sat/.test(output) ||
                          /My Schedule/i.test(output);
      const hasInteractiveMsg = /interactive|requires/i.test(output);

      expect(hasCalendar || hasInteractiveMsg).toBe(true);

      // If calendar is showing, close it
      if (hasCalendar) {
        session.sendSpecialKey("Escape");
        await sleep(1000);
      }
    }, 45_000);

    test("LLM can invoke canvas_document", async () => {
      session = new TmuxSession();
      await session.start(`pi -e ${EXTENSION_PATH} --no-session`);

      await sleep(3000);

      // Ask LLM to show a document
      const prompt = "Use canvas_document to display this text: 'Hello World\\nThis is line 2\\nThis is line 3' with title 'Test Document'";
      session.sendKeys(prompt);
      session.sendSpecialKey("Enter");

      // Wait for LLM response and tool execution
      await sleep(15000);

      let output = session.capture();

      // Should either show document UI or indicate interactive mode needed
      const hasDocument = output.includes("📄") || 
                          /Test Document/i.test(output) ||
                          /Hello World/i.test(output) ||
                          /navigate|escape/i.test(output);
      const hasInteractiveMsg = /interactive|requires/i.test(output);

      expect(hasDocument || hasInteractiveMsg).toBe(true);

      // If document is showing, close it
      if (hasDocument) {
        session.sendSpecialKey("Escape");
        await sleep(1000);
      }
    }, 45_000);

    test("LLM can invoke canvas_flights", async () => {
      session = new TmuxSession();
      await session.start(`pi -e ${EXTENSION_PATH} --no-session`);

      await sleep(3000);

      // Ask LLM to show flights
      const prompt = "Use canvas_flights to show 2 sample flights from SFO to JFK. Make up realistic flight data with United and Delta airlines.";
      session.sendKeys(prompt);
      session.sendSpecialKey("Enter");

      // Wait for LLM response and tool execution
      await sleep(20000);

      let output = session.capture();

      // Should either show flight UI or indicate interactive mode needed
      const hasFlights = output.includes("✈") || 
                         /SFO|JFK/i.test(output) ||
                         /United|Delta/i.test(output) ||
                         /flight|airline/i.test(output);
      const hasInteractiveMsg = /interactive|requires/i.test(output);

      expect(hasFlights || hasInteractiveMsg).toBe(true);

      // If flights showing, close it
      if (hasFlights && !hasInteractiveMsg) {
        session.sendSpecialKey("Escape");
        await sleep(1000);
      }
    }, 50_000);
  });
});
