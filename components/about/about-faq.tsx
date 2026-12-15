const questions = [
  {
    id: "devices",
    question: "What devices can you help with?",
    answer:
      "Phones, tablets, laptops, desktops, gaming consoles and most everyday gadgets. Check our Services page for the full list.",
  },
  {
    id: "diagnosis",
    question: "Not sure what’s wrong with your device?",
    answer: "Most people aren’t. Just describe what it’s doing. We’ll take it from there.",
  },
  {
    id: "timing",
    question: "How long will my repair take?",
    answer: "Many repairs are done the same day. We’ll give you a real timeline once we’ve had a look.",
  },
  {
    id: "cost",
    question: "Can I discuss the cost before a repair?",
    answer: "Every time. You approve the price before we start. No exceptions.",
  },
  {
    id: "care",
    question: "How can I get help with my repair?",
    answer: "Book online, call, or just walk in. All three work.",
  },
];

/** Server-rendered FAQ: every answer is in the initial HTML for search engines. */
export function AboutFaq() {
  return (
    <section className="about-faq-section" aria-labelledby="about-faq-title">
      <div className="about-faq-intro">
        <p className="about-eyebrow">OUR VISION</p>
        <h2 id="our-vision">Our vision</h2>
        <div>
          <p>
            Our vision is to be Scarborough’s trusted local destination for phones, computers and accessories. A place
            where customers can buy, sell, upgrade or repair with confidence.
          </p>
        </div>
      </div>
      <div className="about-faq" id="faq">
        <h2 id="about-faq-title">What can we do for you?</h2>
        <div className="about-faq-list">
          {questions.map((item) => (
            <details key={item.id} className="about-faq-item" name="about-faq">
              <summary className="about-faq-trigger">
                <span className="about-faq-toggle" aria-hidden="true" />
                <span>{item.question}</span>
              </summary>
              <p className="about-faq-answer">{item.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
