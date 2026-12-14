import smtplib
from email.message import EmailMessage

from . import settings as S


def send_summary(results: list[dict], subject: str = "[Email Analytics] Load needs attention") -> None:
    if not S.SMTP["host"]:
        print("SMTP not configured; skipping notification email")
        return
    lines = []
    for r in results:
        lines.append(" | ".join(f"{k}: {v}" for k, v in r.items()))
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"], msg["To"] = S.SMTP["from"], S.SMTP["to"]
    msg.set_content("\n".join(lines) +
                    "\n\nRejected rows (with the reason for each) are in data/rejected/*.errors.csv."
                    "\nFix the rows in the sheet and upload it again.")
    try:
        with smtplib.SMTP(S.SMTP["host"], int(S.SMTP["port"] or 587), timeout=30) as s:
            s.starttls()
            if S.SMTP["user"]:
                s.login(S.SMTP["user"], S.SMTP["password"])
            s.send_message(msg)
    except (OSError, smtplib.SMTPException) as e:   # never let email hide the load result
        print(f"failed to send notification email: {e}")
