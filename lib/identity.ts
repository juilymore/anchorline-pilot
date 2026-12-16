// Used for ONE thing only: the sender name on outgoing email, so the mail from this system can be told apart. It appears nowhere else (not on the site, not in the email body).
export const BUILT_BY = 'Juily More';

/** The ONE mailbox of this system: every email is sent from it and every instruction is read from it. Fixed in code on purpose, so a stray setting cannot move it. */
export const SYSTEM_MAILBOX = 'system@anchorline.joules.co.in';
