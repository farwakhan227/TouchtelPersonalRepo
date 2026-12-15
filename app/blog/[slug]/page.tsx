import { JsonLd } from "@/components/site/json-ld";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { sanitizeBlogHtml } from "@/lib/blog/html";
import { getPublishedBlogPost } from "@/lib/server/blog/posts";
import { articleJsonLd, breadcrumbListJsonLd } from "@/lib/schema";
import { publicPageMetadata } from "@/lib/seo";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import "../blog.css";

export const dynamic = "force-dynamic";
export const dynamicParams = true;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPublishedBlogPost(slug);
  if (!post) return { title: "Article not found" };
  return publicPageMetadata({
    title: `${post.title} | TouchTel Blog`,
    description: post.excerpt,
    pathname: `/blog/${slug}`,
    image: post.imageUrl || undefined,
    type: "article",
  });
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await getPublishedBlogPost(slug);
  if (!post) notFound();
  return (
    <>
      <JsonLd data={articleJsonLd(post)} />
      <JsonLd
        data={breadcrumbListJsonLd([
          { name: "Home", path: "/" },
          { name: "Blog", path: "/blog" },
          { name: post.title, path: `/blog/${post.slug}` },
        ])}
      />
      <SiteHeader active="Blog" />
      <main id="main" className="container blog-article">
        <nav className="breadcrumbs" aria-label="Breadcrumb">
          <a href="/">Home</a>
          <span>›</span>
          <a href="/blog">Blog</a>
        </nav>
        <article>
          <header>
            <span>{post.category}</span>
            <h1>{post.title}</h1>
            <p>{post.excerpt}</p>
          </header>
          {post.imageUrl ? <img className="blog-article-image" src={post.imageUrl} alt="" /> : null}
          <div className="blog-copy" dangerouslySetInnerHTML={{ __html: sanitizeBlogHtml(post.bodyHtml) }} />
          <div className="blog-actions">
            <a className="button" href="/contact-us">
              Ask our team →
            </a>
            <a className="blog-back" href="/blog">
              ← Back to all articles
            </a>
          </div>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
