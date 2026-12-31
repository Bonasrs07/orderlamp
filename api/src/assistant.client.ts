import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import type { Answer } from '../../assistant/src/answer';
import { FactsService } from './facts.service';
import { MenuService } from './menu.service';
import type { Session } from './session';

/** How to reach the assistant service: a service binding on Cloudflare, plain HTTP in Docker. */
export abstract class AssistantTransport {
  abstract send(body: string): Promise<Response>;
}

@Injectable()
export class AssistantClient {
  constructor(
    @Inject(AssistantTransport) private readonly transport: AssistantTransport, @Inject(MenuService) private readonly menu: MenuService,
    @Inject(FactsService) private readonly facts: FactsService,
  ) {}

  async ask(session: Session, question: string): Promise<Answer> {
    // Prices, sales and stock come from the database at the moment of the question, never from the search index.
    const [menu, facts] = await Promise.all([this.menu.forOrders(session), this.facts.for(session)]);
    const body = JSON.stringify({ question, menu, facts });
    const response = await this.transport.send(body).catch(() => undefined);
    if (!response?.ok) throw new ServiceUnavailableException('The assistant is not answering. The rest of the system keeps working.');
    return response.json() as Promise<Answer>;
  }
}
