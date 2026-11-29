import { Inject, Injectable, Logger } from "@nestjs/common";
import * as nodemailer from "nodemailer";
import { CONFIG, Config } from "./config";

export abstract class Mailer { abstract send(to: string, subject: string, text: string): Promise<void>; }

@Injectable()
export class SmtpMailer extends Mailer {
  private log = new Logger("Mail");
  private t: nodemailer.Transporter;
  constructor(@Inject(CONFIG) private cfg: Config) {
    super();
    this.t = nodemailer.createTransport({ host: cfg.mail.host, port: cfg.mail.port, secure: cfg.mail.port === 465, auth: cfg.mail.user ? { user: cfg.mail.user, pass: cfg.mail.pass } : undefined });
  }
  async send(to: string, subject: string, text: string) {
    try { await this.t.sendMail({ from: this.cfg.mail.from, to, subject, text }); }
    catch (e) { this.log.error(`mail to ${to.replace(/(.).+@/, "$1***@")} failed: ${(e as Error).message}`); throw new Error("mail_send_failed"); }
  }
}

/** Test double: captures messages instead of sending them. */
@Injectable()
export class MemoryMailer extends Mailer {
  outbox: { to: string; subject: string; text: string }[] = [];
  failNext = 0; // tests: make the next N sends fail
  async send(to: string, subject: string, text: string) { if (this.failNext > 0) { this.failNext--; throw new Error("mail_send_failed"); } this.outbox.push({ to, subject, text }); }
  lastCode(to: string) { const m = [...this.outbox].reverse().find((x) => x.to === to); return m?.text.match(/\b(\d{6})\b/)?.[1]; }
}
