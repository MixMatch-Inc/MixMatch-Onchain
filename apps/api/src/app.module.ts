import { DynamicModule, Module } from "@nestjs/common";
import { AuthController } from "./auth.controller";
import { AuthGuard, HandleGuard, ProfileGuard, StaffBaseGuard, StaffGuard } from "./auth.guard";
import { AuthService } from "./auth.service";
import { BookingsController } from "./bookings.controller";
import { CatalogController } from "./catalog.controller";
import { Config } from "./config";
import { ConfigModule } from "./config.module";
import { DbModule } from "./db/db.module";
import { DiscoverController } from "./discover.controller";
import { GigsController } from "./gigs.controller";
import { Mailer, MemoryMailer, SmtpMailer } from "./mail";
import { MeController } from "./me.controller";
import { ModerationController } from "./moderation.controller";
import { RateLimit } from "./ratelimit.service";
import { Repo } from "./repo";
import { SocialController } from "./social.controller";
import { AccountController } from "./account.controller";
import { MessagesController } from "./messages.controller";
import { MixDropController } from "./mixdrop.controller";
import { NotificationsController } from "./notifications.controller";
import { Notifier } from "./notifier.service";
import { PostsController } from "./posts.controller";
import { StaffMfa } from "./staff-mfa.service";
import { MixDrops } from "./jobs/mixdrop.service";
import { Outbox } from "./jobs/outbox.service";
import { JobRunner } from "./jobs/runner.service";
import { Tasks } from "./jobs/tasks.service";

@Module({})
export class AppModule {
  static register(config: Config): DynamicModule {
    return {
      module: AppModule, imports: [ConfigModule.forRoot(config), DbModule],
      controllers: [CatalogController, DiscoverController, AuthController, MeController, SocialController, BookingsController, GigsController, ModerationController, PostsController, MessagesController, NotificationsController, AccountController, MixDropController],
      providers: [
        { provide: Mailer, useClass: config.mail.transport === "memory" ? MemoryMailer : SmtpMailer },
        Repo, RateLimit, AuthService, AuthGuard, ProfileGuard, StaffGuard, StaffBaseGuard, HandleGuard,
        Notifier, Outbox, Tasks, MixDrops, JobRunner, StaffMfa,
      ],
      global: true,
    };
  }
}
