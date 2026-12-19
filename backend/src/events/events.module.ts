import { Global, Module } from '@nestjs/common';
import { CrmEventsService } from './crm-events';

@Global()
@Module({
  providers: [CrmEventsService],
  exports: [CrmEventsService],
})
export class EventsModule {}
