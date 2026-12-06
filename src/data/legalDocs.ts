/**
 * Site-facing legal documents (source of truth for /privacy, /terms,
 * /terms-and-conditions and /child-protection). Rendered by
 * src/pages/LegalDoc.tsx. Update here when legal revises a document,
 * then redeploy hosting.
 */
import { TERMS_AND_CONDITIONS_MARKDOWN } from './termsAndConditions';

export type LegalDocKey = 'privacy' | 'terms' | 'terms-and-conditions' | 'child-protection';

export const LEGAL_DOCS: Record<LegalDocKey, { title: string; updated?: string; markdown: string }> = {
  'privacy': {
    title: 'Privacy Statement',
    updated: 'Effective: 19 September 2026',
    markdown: `# Triple 4 Curriculum Online School Privacy Statement

Triple 4 Curriculum Online School (T4C), part of Vessels of Gold (PTY) Ltd, has crafted a new, revolutionary educational pathway packed with skills and experiences for today's innovative learners.
As a result of our pragmatic resources and thoughtful support, we are committed to helping learners, parents, and educators steer their way through this rapidly changing, demanding global environment while flourishing at the same time.

## Purpose

This Privacy Statement describes how we manage your personal information—what we collect, how we use it, and the ways we keep it safe. It's meant to give you a picture of our privacy approach. For full details, see our privacy documents.

## Our Pledge To Privacy

Your privacy matters to us. We treat your information—and the details of your dependents—with respect and care. We follow South Africa's Protection of Personal Information Act (POPIA) to guide everything we do.
If you have questions or concerns about your data, our team is set to help you quickly and clearly.

## What Information Do We Collect?

Here is when we collect your information.

- When you interact with our website, app, or any of our digital products.
- When you purchase our services or products.
- Contact us by phone, email, or message.

### Information about children

We design some platforms specifically for users under 18. We collect information about children when:

- The parent or legal guardian provides it.
- The child uses our platform with their parents' or guardian's approval.

By accepting this Data Protection Policy, you confirm you're of legal age—or you are giving consent for a minor dependent. If we learn we've collected a child's data without the right consent, we will act quickly to address it. POPIA will promptly delete the data or obtain the necessary parental or guardian consent.

### What Information We Collect About You and Your Child

We gather information about you and your children, and any other details you share with us when you use our services, sign up, or contact us.

**Information You Deliver To Us Willingly**

- What you sign up with: information you enter when creating an account, buying a subscription, posting content, or requesting a service.
- Support and Feedback: Information you share when asking for our help, giving options, or taking a survey.
- Purchases and Usage: Information about what you buy from us, your visits to our platform, and what parts you most use.
- Other people's details: For example, names or information about learners or staff you ask us to help.

**Account Holder Details**

- Who you are: Name, gender, ID number, and a copy of your ID.
- How to reach you: your addresses.
- Payments: your bank details if you pay by debit order.

**Parent and Legal Guardian Details**

- Who you are: Name, gender, and ID number.
- Contact: Email and address.

**Minor Dependent Details**

- Who you're dependent is: Name, gender, and a copy of their ID and birth certificate.
- Contact: Email and address.
- Learning history: Student number, report cards, subjects, and school records.

## How We Collect Your Information

- Sign up: We keep the details you share on our forms.
- Getting in touch: We note down what you share when you call, email, send us a message, or post.
- Cookies and analytics: We employ cookies and analytics to see how people use our site. This data is anonymous and is only utilized to make things better.
- Outside sources: We may acquire your information from partners or public records when needed.
- Feedback: Your reviews and testimonials help us improve.

## Your Consent

- Direct Request: We usually ask for your explicit consent before using your data.
- Inferred from Third-Party: Sometimes we infer consent from your actions or follow instructions from a third party you have authorized. In these cases, we strictly respect their confidentiality rules.

## Your Control and Responsibilities

- Cookies Settings: You can turn off cookies, but doing so may limit some platform features.
- Keep Data Updated: Please keep your contact details and those of your minor dependents accurate so we can provide the best service.

## Information Collection and Tracking While Using Our Platform

### Cookies and Automated Tracking

- Strictly Necessary Cookies: We use essential session management cookies to provide core platform functions, such as managing your login sessions and remembering your language selection. We process this data because it is necessary to perform our contract with you.
- Analytics and Preference Cookies: With your explicit consent, we employ analytics tools, pixel tags, and non-essential cookies to store your preferences and track browsing history, clicked links, IP addresses, and browser types. This data helps us generate aggregated statistics to improve our platform.
- Consent Control: You have the right to accept, decline, or control your cookie options at any time via our Cookie Consent Manager. Consent to non-essential cookies is entirely voluntary and can be removed at any time. Withdrawing consent will not remove your access to core services, though certain personalized features may be unavailable. We do not deploy non-essential cookies before receiving your affirmative consent.

### Client Feedback and Testimonials

- Public Comments: If you voluntarily post comments and testimonials on our platforms, we may use them to improve products and services. We process this data because you have clearly and directly authorized us to do so (by publishing the post) or our legitimate interest in improving our business. You retain the right to request removal of your comments at any time.

## Maintenance of Personal and Dependent Data

- Data Correctness: In accordance with the GDPR principle of accuracy, you are responsible for making sure that your personal data and contact details remain up to date.
- Children's Data: If you provide or update data regarding your minor dependents, you affirm that you are the holder of parental responsibility for the child. We process this data strictly to fulfill our contract with you and to deliver our services safely.

## Information Collected Via Third-Party Platforms

When you use our platforms as a third-party solution provider, all data is supplied by the source information provider (Second Party). Because we do not control this transmission, we cannot guarantee the security of information while it is being sent to us. The Second Party is responsible for using secure transmission methods when sending confidential information to the platforms.

Additionally, the Second Party that manages users and controls access to personal data on our platforms is fully responsible for complying with all applicable data protection laws, regulations, and confidentiality obligations.

## Event Photography Notice

- We may take photographs during this event for promotional and marketing use on our official platforms.
- Our function: Our team may capture photos and videos during this event.
- Data endpoint: We may publish these images on T4C website, social media pages, and promotional materials.
- Your Consent: By attending, you acknowledge that we may take photos and videos.
- How to opt out: If you and your minor dependents do not wish to appear in any photo or published media, please notify us in writing at: info@triple4c.com before or during the event.

## Information We Collect From Third Parties

- Authorization: We may collect personal information about you and your minor dependents from third parties, but only if you have instructed them to disclose it to us.
- Use Limits: We strictly limit our processing of this data to the specific boundaries authorized by that third party.

## Third-Party Links and Policies

T4C platforms may include links to external websites, and other websites may link to us. We do not control the content or data collection practices of these third-party sites. We strongly advise you to explore their privacy policies and terms before sharing any personal information, as we are not liable for data collected by third parties.

### Independent Units

Third parties that connect to or from our platforms operate independently from us. They are solely responsible for managing their own content and handling the personal information they collect.

### Third-Party Cookies

Our third-party service provider may employ cookies on our platform. We do not have access to or control over these cookies. This privacy statement applies only to our utilization cookies, not to those used by third parties.

### Visitors Tracking

All visitors are requested to register their details upon arrival at our office. T4C retrieves this data for site security, access control, and emergency evacuation headcounts.

## Information Collected Via Social Media

When you are a minor dependent, send us an inquiry, leave a comment, or send us a direct message on our platform or social media channels, we may collect your personal information. We use this data solely to address your comments and resolve your inquiries.

## Feedback Incentive

We reach out to former clients to understand why their registration ended. We utilize this feedback strictly for internal statistics. You may skip any questions or opt out at any time.

## How We Use Your Personal Information

We use the information we collect about you and your minor dependents for the following purposes:

- Account Setup and Registration: To verify your minor dependents' identity, complete registration, and open your account.
- Service Delivery: To provide the products, services, or information you request, and to notify you about updates and changes to our products.
- Customer Service and Assistance: To respond to your questions, comments, and complaints.
- Enhancement: T4C verifies that our platform content is displayed effectively on your specific device and to enable your participation in interactive features.
- Marketing: To share announcements, promotional materials, and information about products and services that may interest you, provided you have consented to these communications.
- Contracts and Record Keeping: To maintain records of your registered products or services, and to fulfill or enforce any contracts established between us.

## Who We Share Your Information with Regularly

- Internal team: Employees who help deliver our services.
- Education Alliances: Schools, learning centers, tutor and assessment providers linked to your account.
- Business and Support Contractors: Suppliers, IT infrastructure maintainers, delivery and courier services, and warehouse providers.
- Professional Advisors: Legal, business, and consultants, as well as auditors.
- Authorities and Stakeholders: Regulatory agencies, shareholders, and key stakeholders.

## Who We Share Your Information With as Needed (AD HOC)

- Legal and Law Enforcement: Government Authorities and police when it is required by law.
- Examination Boards: Relevant boards for minor dependents entering the Further Education and Training (FET) phase.

## Our Privacy Protections

- Strict Agreement: Third parties must follow our contractual privacy rules.
- Security: We use reasonable measures to keep your data safe.
- Business Transfers: If the company merges or is sold, the new owner must follow the privacy rules.

## Exporting Data Internationally

We are likely to forward your personal information outside of South Africa. Any such transfer will comply with section 72 of the Protection of Personal Information Act (POPIA).

## How do we keep your personal information?

We securely store your personal data for only as long as necessary to fulfill the purpose for which it was collected.

Specifically, we keep your personal details, registration, assessments, curriculum, and financial information throughout your relationship with us. After our relationship ends, we retain this for an additional five years, or as long as applicable laws and regulations require.

## How We Protect Your Information

Vessels of Gold takes strong measures to protect your personal data and requires all third-party partners to follow the same high standards.

### Our Core Security Measures

- Leadership and Oversight: We have appointed a group information officer and deputy information officers to monitor data security, assess access risk, and ensure compliance with privacy laws.
- Risk Assessments: We consistently review physical and digital environments to identify and address security threats.
- Access Control: We restrict data access strictly to permitted personnel and third parties who need it to perform their jobs.
- Third-Party Standards: We require all external partners to sign a privacy and information protection agreement before receiving any data.
- Data Encryption: We encrypt confidential information whenever it is transmitted.
- Staff training: We run ongoing employee training programs to reinforce our privacy and security policies.

## Your Responsibilities

- Voluntary Sharing: We only provide personal information when you choose to provide it.
- Account Security: If you create an account on our platform, your information is protected by a unique ID and password.
- Safe Habits: Never share your password with anyone, and always log out when you are finished.
- Secure Transmission: You are responsible for using safe and reliable methods when sending confidential information to us.

## Limitations and Liability

While we use commercially acceptable methods to protect your data, no electronic system or transaction is 100% secure, and we cannot provide total security.

## Products and Services Updates

We may contact you about our products and services, related events. We do this if you have given us your consent, or if you are an existing customer who bought or inquired about similar products or services (known as a "soft-opt-in").
You can opt out at any time. Every marketing message we send includes a clear and simple way to unsubscribe from future communications.

## Keeping your data up to date

Please contact the appropriate department and follow their security checks to update your personal details.
Precise personal records are essential. You may update your details by contacting the appropriate department and completing the required security and authentication steps.

## Your Rights

You and your minor dependent have the right to:

- See the personal information we have about you.
- Update or fix any incorrect information we have in our records.
- Report misuse of your data.
- Delete your data: You can withdraw your consent and ask us to remove your information completely by calling or writing to us.

## How To Contact Us

- Email: Send your request or concern to info@triple4c.com
- What to include: Please enter the full name and student number of your minor dependent, or the full name of the account holder.
- Verification: We may ask for extra details to confirm your identity to protect against fraud.
- Response time: We will reply as soon as reasonably possible. We may charge a small fee for physical costs (such as printing and posting) where the law allows.
- Agreement: If you do not agree with this Privacy Statement, you cannot use our platforms.

## Changes To This Policy

It is Triple 4 Curriculum Online School's right to amend or adapt this Privacy Statement at our sole discretion. Any modifications will take effect immediately upon posting the updated policy on our platforms.

### Consent

By consenting to this Privacy Statement, you certify that you have reached the age of maturity in your jurisdiction, or that you are of legal age and consent to your minor dependents using our platforms.
When you use our platforms or register as a patron, you consent to the collection, storage, and use of personal information, including any future updates you provide as specified in this Privacy Statement. This consent also extends to any personal information you submit regarding your minor dependent. You warrant that you are legally authorized to grant this consent and make decisions on behalf of your minor child.
`,
  },

  'terms': {
    title: 'Website Terms of Use and Student Code of Conduct',
    updated: 'Last updated: 16 October 2026',
    markdown: `# Terms of Use and Student Code of Conduct

## Definitions & Interpretation

In these Terms, the following words have specific meanings:

- **"Website"**: Triple 4 Curriculum Online School website and its services.
- **"Parent" or "Guardian"**: the adult responsible for the student's use of the Website.
- **"Student"**: any child or minor enrolled in our classes.
- **"Content"**: all materials, lessons, videos, worksheets, and resources provided by Triple 4 Curriculum Online School.
- **"User Content"**: anything created by students or parents and shared on the Website (such as messages, videos, or work).
- **"Class"**: any live or recorded lesson or course provided by Triple 4 Curriculum Online School.

If any other terms seem unclear, just ask us for clarification.

## Agreement to Terms

We wrote these guidelines to help everyone understand how Triple 4 Curriculum Online School works and what we expect in our community. Please read them before using our website or signing up for classes.
When you use our website, you are agreeing to follow these Terms of Use. If anything here doesn't work for you, please don't use the website.

## Age Eligibility and Parental Consent

Our website is designed for learners under 18, but only a parent or guardian can create and manage an account or handle payments.
Our virtual classrooms are designed for children and teens, but we always ask an adult to help with signing up and payments. We believe learning is better together, so we encourage parents and carers to stay involved—whether you're troubleshooting a tech issue or celebrating a great project.

- You accept full responsibility for the Minor's use of the Website, including any financial obligations or legal liabilities incurred by the Minor.
- You consent to the collection and processing of the Minor's personal information as described in our [Privacy Policy](/privacy).
- We use cookies and analytics to help improve our site and your experience. If you live outside South Africa, your data may be stored or processed in other countries as explained in our Privacy Policy.

Your Triple 4 Curriculum Online School account is your key to learning adventures. When you register, please:

- Use accurate and up-to-date information.
- Keep your password safe, and let us know if anything seems off.
- If you ever have questions or need help with your account, just ask—we're here for you.

You'll help make sure your child follows our rules for using the website and participating in classes. Children can't sign up or buy classes themselves—they need their parents or guardians to help.

## 2. Live Virtual Classrooms

We use Google Meet for our live classes. When you sign your child up for a class, here's what to know:

### 3. We deliver

We use Google Meet (provided by Google) for our classes, but Google runs that service. If it goes down or has issues, we'll support you as best we can, but some things are outside our control. Classes may be recorded for quality and for learners who missed a session; recordings are handled as described in our Privacy Statement.

- **Classroom Privacy and Access**: Live classes are only for the student who's signed up. Parents can help younger kids get set up, but please don't invite friends, siblings, or anyone else to join or watch. Keep meeting links and passwords private.
- Please don't record, take screenshots, or save any part of the live class—this includes video, audio, or chat message logs.
- Sometimes, we record classes for safety, quality, or to share with students who missed a session. These recordings are kept safe and only shared within the Triple 4 Curriculum Online School as explained in our Privacy Policy.
- For a great class experience, we ask students to keep their cameras on unless they've discussed something different with the teacher. Please dress for school and try to sit somewhere quiet (not in a bedroom), or use a background if needed.
- A smooth learning experience starts with the right tools. You'll need a steady internet connection and a device like a laptop or tablet. If something's not working, reach out—our team loves solving tech puzzles! If your family needs extra accessibility support, tell us what would help, and we'll do our best.
- We value every learner's background and abilities. Let us know how we can support your learning journey.
- **Technology Requirements**: To get the most out of our online classes, you'll need a reliable internet connection, a computer or tablet, and access to Google Meet (a modern browser such as Chrome, Edge, or Safari is enough). If you have technology issues, let us know, and we'll try to help.

## 3. Fees, Payments, and Billing

By enrolling in a paid class, course, or subscription plan on the Website, you agree to the following financial terms:

- **Pricing**: You'll find all our class prices on our website. If we ever need to change prices, the new rates won't apply to anything you've already paid for.
- **Payment Methods**: Please keep your account and payment details up to date so we can process your orders smoothly.
- **Billing**: Our payment partners handle payments securely. For subscriptions, we'll automatically charge you at the start of each period until you cancel.
- **Non-Payment**: If a payment isn't made on time, we'll pause access to classes and materials until everything is sorted.

## 4. Cancellations and Refund Policy

Because we plan our classes and teachers ahead of time, here's how our refund policy works:

- We want you to be happy with your experience. If you change your mind within two weeks of signing up (and haven't started the class), we'll give you a full refund. If you've started, we'll work out a fair solution together.
- If we ever have to cancel a class (for example, if a teacher is ill or there's a technical problem), we'll do our best to offer a make-up session or refund you for that class.
- If your child misses a class for personal reasons, holidays, or illness, we can't offer refunds or make-up sessions.
- Want to stop your subscription? Just log in and cancel anytime. You'll keep access until your current period ends. We don't split refunds for unused days, but we're happy to chat if you have special circumstances.

## 5. Intellectual Property Rights

Our lessons, videos, and learning tools reflect our team's passion and creativity. We love to share, but please don't repost or use our materials outside of Triple 4 Curriculum Online School unless you've checked with us first.
You can use our website and its content for your own learning, but please don't copy, share, or use it for any business purposes unless we say it's okay.

## 6. User Accounts and Registration

To sign up for classes, a parent or guardian needs to create an account. To access:

- Provide accurate, up-to-date information when you register.
- Keep your password safe and only let people you trust use your account.
- Let us know right away if you think someone is using your account without permission.
- We may change or remove usernames if we think they're not appropriate for our school community.

## 7. Acceptable Use Policy

To keep things safe and respectful, please don't:

- Use the Website in a way that could damage it or make it hard for others to use.
- Use our website for anything that would hurt others or break the law. We trust you to use the Triple 4 Curriculum Online School responsibly.
- Share or upload anything with viruses, malware, or other bad software.
- Use bots or automated tools to collect data from the website.

## 8. User-Generated Content and Safeguarding

Students can join live classes or online discussions and might share messages, videos, or other content. Anything students create (like projects or essays) belongs to them, but by sharing it on the Website, you give Triple 4 Curriculum Online School permission to use it for running the school or (with your consent) for marketing purposes. We'll always ask a parent before using student work in public materials.
Your safety is our top priority. If you notice something that doesn't feel right—online or in a class—tell a teacher or email us straight away. We promise to listen and take action to keep our community safe. We may review or remove anything shared that breaks our rules or puts anyone at risk. Serious rule-breaking could result in suspension from the school, and we may not issue a refund.

## 9. Student Code of Conduct

To keep our classes safe and welcoming, students should follow these simple rules:

- **Our golden rule: kindness comes first.** We believe every student and family brings something special to our community. Show up prepared, celebrate your classmates' successes, and never hesitate to ask questions or share something new. We're building a learning space where everyone's voice matters, curiosity is celebrated, and you're invited to help make our community even better.
- **Dress Appropriately**: Students must be fully and appropriately dressed for a school environment.
- **Follow Classroom Instructions**: Keep webcams turned on unless otherwise agreed. Keep your microphone muted unless asked to speak. Use the virtual "Raise Hand" feature to participate, and keep the chat box focused strictly on the lesson.
- **Keep the Space Private**: Do not share classroom links. Do not take screenshots, photos, or video recordings of other participants. Do not use inappropriate or distracting virtual backgrounds.

If a student breaches this Code of Conduct, the teacher may issue a warning, temporarily mute/turn off the camera, or remove the student from the live lesson. Severe or continuous disruptions may result in account termination without a refund.

## 10. Limitation of Liability

If something goes wrong with our website, we'll do our best to fix it quickly. We can't cover losses caused by things outside our control, but we always aim to help you get back on track.

## 11. Termination

If you or your child breaks the rules or causes repeated problems, we may have to close your account. If this happens, we can't refund any remaining classes or subscriptions.

## 12. Governing Law

These Terms and your use of the website are covered by the laws of England and Wales. Any disputes will be handled in the courts of England and Wales. Where we process your personal information (and the personal information of your minor dependents) in South Africa, we do so in accordance with South Africa's Protection of Personal Information Act (POPIA), as described in our [Privacy Statement](/privacy). If you live outside the UK or EU, you may have additional rights or protections under your local laws, and we'll do our best to comply with them where required.

## 13. Changes to These Terms

We may update these Terms from time to time. We'll update the "Last updated" date, and if there's a major change, we'll try to notify parents by email.

## 14. Contact Us

If something isn't working or you have a problem, let us know. We treat every concern with care and work together to find a solution. Sometimes, tech hiccups or big storms interrupt our service—if that happens, we'll keep you in the loop and work to get things back on track fast.

## 15. Links to Other Websites

Sometimes our website contains links to other websites or resources. We're not responsible for the content or privacy practices of those sites—please check their terms if you visit them.

## Service Interruptions & Force Majeure

Sometimes, things like storms or internet outages are out of our hands. If something interrupts your classes, we'll let you know and work with you to find a solution.

## Parental Consent for Media Use

If we ever want to use photos, videos, or testimonials from classes for marketing, we'll always ask for your explicit consent first.

## Age Restrictions & Verification

We may ask for proof of age or parental status to keep our school community safe, especially for very young children.

## Severability & Waiver

If any part of these guidelines doesn't apply, the rest still stands—and we'll always work with you to find a fair solution.

---

**Triple 4 Curriculum Online School**
South Africa: 178 Daisy Street, Sandton, Johannesburg, South Africa
UK: 82 High Road, Tottenham, London N15 6JU
info@triple4c.com
`,
  },

  'terms-and-conditions': {
    title: 'Terms & Conditions (Detailed)',
    updated: 'Last updated: 6 December 2026 · Version 2.0',
    markdown: TERMS_AND_CONDITIONS_MARKDOWN,
  },

  'child-protection': {
    title: 'Child Protection and Safeguarding Policy',
    updated: 'Reviewed annually by school leadership and the DSL',
    markdown: `# Child Protection and Safeguarding Policy for Triple 4 Curriculum Online School (T4C)

## 1. Introduction & Statutory Framework

T4C is committed to protecting the welfare of all learners in our virtual ecosystem. Because we operate an online learning environment based in South Africa with an international student body, this policy is built to align tightly with:

- The South African Children's Act (Act 38 of 2005) and the Department of Basic Education's child protection frameworks.
- International digital safety guidelines, including the UK's Keeping Children Safe in Education (KCSIE) principles and global online grooming prevention standards.

We acknowledge that child abuse, bullying, grooming, and exploitation can occur in virtual spaces just as easily as on a physical campus. This policy sets out our mandatory protocols for identifying and managing online safety risks.

## 2. Defining Safeguarding in an Online Context

Safeguarding in a digital school like T4C involves protecting learners from four primary areas of risk:

- **Content**: Exposure to illegal, inappropriate, harmful, or age-unsuitable material on the internet or within communication channels.
- **Contact**: Harmful online interactions with adults or peers, including grooming, digital radicalization, and predatory tracking.
- **Conduct**: Harmful personal digital behaviors, such as cyberbullying, creating or distributing explicit self-generated images, or sharing unauthorized photos of peers.
- **Commerce**: Exposure to online financial scams, phishing, or predatory marketing targeted at youth.

### Examples of Online Risk Areas

To ensure all stakeholders clearly recognize online risks, we define each area as follows:

- **Content**: Includes violent videos, hate speech, pornography, or misinformation.
- **Contact**: Includes unsolicited friend requests, grooming, or manipulative communication from strangers or peers.
- **Conduct**: Includes cyberbullying, spreading rumors, or sharing explicit images.
- **Commerce**: Includes phishing scams, fake scholarships, or predatory advertising targeting students.

These examples help staff and parents identify specific scenarios that require attention or intervention.

## 3. Mandatory Staff Protocols & Code of Conduct

All educators and administrative staff at T4C undergo thorough background screening—including verification against the National Register for Sex Offenders (NRSO) where applicable—and must comply with the following digital boundaries:

- **One-on-One Live Sessions**: One-on-one remediation sessions must be pre-scheduled, recorded by the teacher, and accessible to school leadership for auditing. Parents must be notified of scheduled one-on-one sessions.
- **Communication Rules**: All communication must flow through the school-issued accounts. Teachers are strictly forbidden from contacting students via private social media profiles or personal messaging apps (e.g., personal WhatsApp).
- **Live Streaming Professionalism**: Faculty must stream from neutral backgrounds, maintain professional digital attire, and immediately remove or mute any participant displaying inappropriate behavior.

## 4. Reporting Procedures & Designated Safeguarding Lead (DSL)

If a student, parent, or teacher suspects that a child is experiencing harm, neglect, or online abuse, the issue must be reported immediately.

- **Designated Safeguarding Lead (DSL)**: T4C maintains an appointed DSL responsible for handling safety concerns.
- **Internal Reporting Process**: Concerns should be reported directly to the DSL via email at zanolaamanzi@triple4c.com.

### 4.1 Role of the Designated Safeguarding Lead (DSL)

The DSL receives and investigates all safeguarding reports. Upon receiving a report, the DSL will:

- Acknowledge receipt of the concern within 24 hours.
- Assess the information and determine the level of risk.
- Initiate appropriate actions, which may include contacting social services or law enforcement.
- Keep the reporting party updated on the progress and outcome, while maintaining confidentiality.

Contact details for the DSL are included in all parent and staff communications and are available and visible on the T4C website.

### 4.2 Communication of the Policy

This policy is shared with all staff and parents at the start of each academic year and whenever it is updated. Students are introduced to safeguarding measures during orientation and through age-appropriate digital safety lessons. Staff receive ongoing training through annual workshops and online modules.

### 4.3 Policy Review and Updating

The school leadership team and the DSL review this policy annually. The DSL revises it in response to legislative or technological changes, or after any safeguarding incident that highlights a gap in current procedures. The school promptly communicates all updates to staff, students, and parents.

### 4.4 Record-Keeping and Confidentiality

All safeguarding concerns and actions are documented securely by the DSL. Records are stored in compliance with South African data protection laws. Only those directly involved in a case can access the records, and all information is treated as confidential unless sharing is required for child protection purposes.

**Statutory Duty to Report**: In accordance with Section 110 of the South African Children's Act, our staff are legally designated as mandated reporters. If there is reasonable suspicion that a learner has suffered abuse or deliberate neglect, T4C will report the matter to local child protective services or police authorities immediately.

## 5. Scope of This Policy

This policy applies to everyone involved in the T4C learning community:

- **Staff and leadership**: teachers, tutors, invigilators, administrators, and volunteers, whether employed or contracted.
- **Third parties**: assessment providers, IT maintenance contractors, and guest presenters with access to learners.
- **Learners and parents/guardians**: in respect of conduct in live classes, chat, discussion forums, assignments, and school events.

It covers every space where T4C operates, including Google Meet classrooms, in-platform messaging and assignment workflows, email, social media channels, and any in-person events or offices operated by T4C.

## 6. Types of Abuse and Indicators of Concern

For the purposes of this policy, abuse includes the categories recognised by the Children's Act (Act 38 of 2005):

- **Physical abuse**: deliberate harm or injury; unexplained bruises, flinching, or reluctance to be on camera.
- **Sexual abuse**: any sexual act or involvement with a child; age-inappropriate sexual knowledge or behaviour.
- **Emotional or psychological abuse**: threats, humiliation, intimidation, bullying, or rejection; withdrawal, anxiety, or drop in academic performance.
- **Neglect**: failure to meet a learner's basic needs; chronic hunger, fatigue, or being repeatedly left unsupervised during sessions.
- **Commercial exploitation**: child labour, trafficking, or using a child for financial gain.
- **Online-specific harm**: grooming, cyberbullying, sextortion, pressure to share intimate images, exposure to harmful content, or contact from unknown adults.

Staff should report any concern — even if it is only a suspicion and no proof exists. It is never the staff member's job to investigate or verify; that responsibility rests with the DSL.

## 7. Prevention: Safer Recruitment and Training

All educators and administrative staff at T4C are vetted before gaining access to learners:

- Identity and qualification verification, reference checks, and interviews focused on safeguarding.
- Screening against the **National Register for Sex Offenders (NRSO)** and the **National Child Protection Register**, where applicable under South African law.
- Signing T4C's confidentiality, privacy, and acceptable-use agreements before any learner contact.
- Annual safeguarding training, plus refresher training after any change to this policy or a reported incident.
- A designated DSL and at least one deputy, so concerns always have a recipient outside office hours.

## 8. Online Safety Expectations for Learners

Learners are taught and expected to follow these rules (in age-appropriate language):

- Never share personal details (address, phone number, passwords, school schedule) in class chat or with strangers online.
- Never meet anyone in person whom you only know online, without a parent or guardian present.
- Do not screenshot, record, or share images of classmates or teachers.
- Treat others with respect: no bullying, insults, or sharing others' private messages.
- If anything — a message, an image, a request — makes you uncomfortable, tell a parent, your teacher, or the DSL immediately. You will never be punished for reporting in good faith.

## 9. Response and Investigation Procedure

When a concern is reported, the DSL will:

1. **Acknowledge receipt within 24 hours** and record the report securely.
2. **Assess immediate risk**. If a child is in immediate danger, contact the South African Police Service (10111, or 112 from a mobile) before any internal step.
3. **Preserve evidence**: chat logs, emails, recordings, and screenshots are retained unaltered and never deleted during an active concern.
4. **Refer onward** to a social worker at the Department of Social Development, an accredited child protection organisation, or the authorities as the case requires.
5. **Inform the parent or guardian** of the learner involved, unless doing so would place the learner at greater risk.
6. **Document and review**: keep a confidential written record of findings and actions, and review the case with school leadership to identify any systemic gap.

## 10. Support for Learners and Referral Contacts

Learners affected by a safeguarding concern are offered support appropriate to their age and circumstances, including access to counselling and a trusted adult within the school. Available external resources:

- **Childline South Africa**: 0800 055 555 (free, 24 hours)
- **SAPS**: 10111 (emergency), 112 (from any mobile phone)
- **Department of Social Development**: local social worker / child protection services

## 11. Sanctions, Whistleblowing and Escalation

- **Staff breaches** of this policy — including unauthorised private contact with learners, failure to report, or inappropriate conduct in class — are subject to disciplinary action up to and including dismissal, and referral to the authorities where the law requires it.
- **Learner breaches** are handled under the Student Code of Conduct in the Terms of Use.
- **Good-faith reporting is always protected**. No staff member, learner, or parent will suffer retaliation for raising a concern honestly.
- **Escalation**: if you are not satisfied with the DSL's handling of a report, you may escalate it to school leadership and, for data-protection concerns, to the Information Officer (see the Privacy Statement).

## 12. Contact for This Policy

Reports and questions about this policy go to the Designated Safeguarding Lead: **zanolaamanzi@triple4c.com**. This contact is included in all parent and staff communications and is published on the T4C website.
`,
  },
};
