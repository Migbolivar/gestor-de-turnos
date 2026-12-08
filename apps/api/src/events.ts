import { EventEmitter } from 'node:events';

export type AppEvent = {
  type: 'queue.updated' | 'ticket.near' | 'ticket.called' | 'ticket.recalled' | 'ticket.served' | 'ticket.missed' | 'ticket.created';
  serviceId?: string;
  ticketNumber?: string;
  counterId?: string;
  counterName?: string;
  payload?: unknown;
  ts: string;
};

class Bus extends EventEmitter {
  publish(event: AppEvent) {
    this.emit('event', event);
  }
}

export const bus = new Bus();
