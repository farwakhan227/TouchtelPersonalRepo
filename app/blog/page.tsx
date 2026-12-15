import { InternalPageHero } from "@/components/site/internal-page-hero";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { listPublishedBlogPosts } from "@/lib/server/blog/posts";
import { publicPageMetadata } from "@/lib/seo";
import type { Metadata } from "next";
import "./blog.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = publicPageMetadata({
  title: "Tech Maintenance Tips & Buying Guides | TouchTel Blog",
  description:
    "Practical tech advice from active repair technicians. Learn how to extend phone battery life, evaluate pre-owned laptops, and handle liquid damage emergencies.",
  pathname: "/blog",
});

export default async function Page() {
  const posts = await listPublishedBlogPosts();
  return (
    <>
      <SiteHeader active="Blog" />
      <main id="main">
        <div className="container breadcrumbs">
          <a href="/">Home</a>
          <span>›</span>
          <span>Blog</span>
        </div>
        <InternalPageHero
          sentence
          eyebrow="THE TOUCHTEL BLOG"
          title={<>Practical Tech Advice from Real Technicians</>}
          description="No fluff, just straightforward guidance from our repair bench to help you get the most performance and longevity out of your devices."
          images={[
            { src: "/assets/secondary-hero-blog.png", alt: "Gaming console, controller and monitor" },
            { src: "/assets/secondary-hero-headphones.png", alt: "Headphones, earbuds, tablet and phone" },
            { src: "/assets/secondary-hero-gadgets.png", alt: "Laptop, tablet, phone, smartwatch and portable speaker" },
          ]}
        />
        <section className="container blog-list">
          <div className="blog-heading">
            <h2>Featured Articles & Guides</h2>
          </div>
          {posts.length === 0 ? (
            <p className="blog-empty">New articles will appear here.</p>
          ) : (
            <div className="blog-grid">
              {posts.map((post) => (
                <article className="blog-card" key={post.id}>
                  <a href={`/blog/${post.slug}`} aria-label={`Read ${post.title}`}>
                    {post.imageUrl ? <img src={post.imageUrl} alt="" /> : <span className="blog-card-fallback" />}
                  </a>
                  <div>
                    <span>{post.category}</span>
                    <h3>
                      <a href={`/blog/${post.slug}`}>{post.title}</a>
                    </h3>
                    <p>{post.excerpt}</p>
                    <a className="blog-read" href={`/blog/${post.slug}`}>
                      Read Full Article
                    </a>
                  </div>
                </article>
              ))}
            </div>
          )}
          <aside className="blog-cta">
            <div>
              <h2>Have a question about your device?</h2>
              <p>Talk to our local team for help with your next step.</p>
            </div>
            <a className="button" href="/contact-us">
              Get in touch →
            </a>
          </aside>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
