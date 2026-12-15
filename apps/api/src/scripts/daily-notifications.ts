import { PrismaClient } from '@prisma/client';
import dotenv from 'dotenv';
import { dailyNotificationsLogger } from '../utils/dailyNotificationsLogger';
import { createClerkService, UserInfo } from './utils/clerk';
import { buildMessage, findDueOccasions, groupByUser } from './utils/due-occasions';
import { createTwilioService } from './utils/twilio';
dotenv.config();

export interface RunOptions {
  /** The day to send for. Only the UTC date part is used. */
  today: Date;
  /** Log the messages instead of sending them. */
  dryRun: boolean;
  /** Only process this Clerk user ID (for testing against real data). */
  onlyUserId?: string;
}

/**
 * Parse the command-line flags:
 *   --dry-run           print messages instead of sending SMS
 *   --date=YYYY-MM-DD   pretend today is this date (UTC)
 *   --user=<clerkId>    only process this user
 * With no flags, behaviour is unchanged: today's date, real SMS, all users.
 */
export function parseCliArgs(argv: string[], now: Date = new Date()): RunOptions {
  const valueOf = (flag: string) => argv.find((arg) => arg.startsWith(`${flag}=`))?.split('=')[1];

  const dateArg = valueOf('--date');
  let today = now;
  if (dateArg !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateArg)) {
      throw new Error(`Invalid --date "${dateArg}": expected YYYY-MM-DD`);
    }
    today = new Date(`${dateArg}T00:00:00Z`);
    if (Number.isNaN(today.getTime()) || today.toISOString().slice(0, 10) !== dateArg) {
      throw new Error(`Invalid --date "${dateArg}": not a real calendar date`);
    }
  }

  return {
    today,
    dryRun: argv.includes('--dry-run'),
    onlyUserId: valueOf('--user'),
  };
}

class DailyNotificationService {
  private prisma = new PrismaClient();
  private clerkService = createClerkService();

  private formatUserName(userInfo: UserInfo): string {
    if (userInfo.firstName && userInfo.lastName) {
      return `${userInfo.firstName} ${userInfo.lastName}`;
    }
    if (userInfo.firstName) {
      return userInfo.firstName;
    }
    if (userInfo.lastName) {
      return userInfo.lastName;
    }
    return userInfo.userId;
  }

  async run({ today, dryRun, onlyUserId }: RunOptions): Promise<void> {
    // Clear the log file at the start of each script run
    dailyNotificationsLogger.clearLogFile();
    dailyNotificationsLogger.info('Starting daily notification script...');
    if (dryRun) {
      dailyNotificationsLogger.info('DRY RUN: messages will be logged, not sent.');
    }

    // Twilio is only needed when actually sending.
    const twilioService = dryRun ? null : createTwilioService();

    try {
      dailyNotificationsLogger.info(`Checking for occasions due on ${today.toISOString().slice(0, 10)} (UTC)`);

      // 1. Everything due today, across all users: on-the-day + heads-ups (one query).
      let dueItems = await findDueOccasions(this.prisma, today);
      if (onlyUserId) {
        dueItems = dueItems.filter((item) => item.userId === onlyUserId);
        dailyNotificationsLogger.info(`Only processing user ${onlyUserId}`);
      }

      // 2. Group by user, so each user gets one combined SMS.
      const byUser = groupByUser(dueItems);
      dailyNotificationsLogger.info(`Found ${dueItems.length} due occasion(s) for ${byUser.size} user(s)`);

      let usersProcessed = 0;
      let messagesSent = 0;

      for (const [userId, items] of byUser) {
        usersProcessed++;
        try {
          // 3. Clerk lookup only for users with something due.
          const userInfo = await this.clerkService.getUserInfo(userId);
          const userName = this.formatUserName(userInfo);
          dailyNotificationsLogger.info(`Processing user ${usersProcessed}/${byUser.size}: ${userName}`);

          if (!userInfo.phoneNumber) {
            dailyNotificationsLogger.info(`No phone number found for user ${userName}. Skipping.`);
            continue;
          }

          // 4. Build one message and send it (or log it in a dry run).
          const message = buildMessage(items);

          if (!twilioService) {
            dailyNotificationsLogger.info(`[dry run] Would send to ${userInfo.phoneNumber}:\n${message}`);
            continue;
          }

          const success = await twilioService.sendSMS(userInfo.phoneNumber, message);
          if (success) {
            messagesSent++;
            dailyNotificationsLogger.info(`Message sent successfully to user ${userName}`);
          } else {
            dailyNotificationsLogger.error(`Failed to send message to user ${userName}`);
          }
        } catch (error) {
          dailyNotificationsLogger.error(`Error processing user ${userId}:`, error);
          // Continue to next user
        }
      }

      dailyNotificationsLogger.info(`Script completed successfully.`);
      dailyNotificationsLogger.info(`Users processed: ${usersProcessed}`);
      dailyNotificationsLogger.info(`Users sent messages: ${messagesSent}`);
      dailyNotificationsLogger.info(`Logs saved to: ${dailyNotificationsLogger.logFilePath}`);
    } catch (error) {
      dailyNotificationsLogger.error('Fatal error in daily notification script:', error);
      throw error;
    } finally {
      await this.prisma.$disconnect();
    }
  }
}

async function main() {
  try {
    const options = parseCliArgs(process.argv);
    const service = new DailyNotificationService();
    await service.run(options);
    dailyNotificationsLogger.info('Daily notification script completed successfully');
  } catch (error) {
    dailyNotificationsLogger.error('Daily notification script failed:', error);
    process.exit(1);
  }
}

// This prevents the script from running when imported by other modules
if (require.main === module && process.argv.includes('--run-daily-notifications')) {
  main();
}

export { DailyNotificationService };
