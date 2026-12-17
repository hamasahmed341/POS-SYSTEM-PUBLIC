import WebSocket from 'ws';
import { AgentCommandSchema, type AgentCommand, type AgentAck } from './protocol.js';

export type CommandHandler = (command: Exclude<AgentCommand, { type: 'PING' }>) => Promise<AgentAck>;

export class BackendConnection {
  private socket?: WebSocket;
  private stopped = false;
  private retryMs = 1000;

  constructor(
    private readonly url: string,
    private readonly deviceId: string,
    private readonly getSecret: () => Promise<string>,
    private readonly onCommand: CommandHandler,
    private readonly onState: (state: 'CONNECTING' | 'CONNECTED' | 'DISCONNECTED' | 'ERROR') => void,
  ) {}

  start(): void { this.stopped = false; void this.connect(); }
  stop(): void { this.stopped = true; this.socket?.close(1000, 'Agent stopped'); }

  private async connect(): Promise<void> {
    if (this.stopped) return;
    this.onState('CONNECTING');
    try {
      const secret = await this.getSecret();
      const socket = new WebSocket(this.url, {
        headers: { Authorization: `Bearer ${secret}`, 'X-Agent-Device': this.deviceId },
        handshakeTimeout: 10_000,
      });
      this.socket = socket;
      socket.on('open', () => { this.retryMs = 1000; this.onState('CONNECTED'); });
      socket.on('message', async raw => {
        let parsed: unknown;
        try { parsed = JSON.parse(raw.toString()); } catch { return; }
        const result = AgentCommandSchema.safeParse(parsed);
        if (!result.success) return;
        const command = result.data;
        if (command.type === 'PING') {
          socket.send(JSON.stringify({ type: 'PONG', requestId: command.requestId, at: new Date().toISOString() }));
          return;
        }
        try {
          const ack = await this.onCommand(command);
          if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(ack));
        } catch (error) {
          const ack: AgentAck = { type: 'COMMAND_ACK', jobId: command.jobId, status: 'FAILED', message: error instanceof Error ? error.message : 'Command failed', completedAt: new Date().toISOString() };
          if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(ack));
        }
      });
      socket.on('close', () => { this.onState('DISCONNECTED'); this.scheduleReconnect(); });
      socket.on('error', () => this.onState('ERROR'));
    } catch {
      this.onState('ERROR');
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.stopped) return;
    const delay = this.retryMs + Math.floor(Math.random() * 500);
    this.retryMs = Math.min(this.retryMs * 2, 30_000);
    setTimeout(() => void this.connect(), delay);
  }
}
