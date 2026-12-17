---
layout: home
title: Home
---

<div class="home-page">
  <div class="intro">
    <img class="intro-photo" src="/images/profile.jpg" alt="Alireza Javid (cartoon avatar)" />
    <div>
      <h1>Alireza Javid</h1>
      <p class="intro-role">PhD Student · UC San Diego</p>
      <ul class="intro-links">
        <li><a href="mailto:{{ site.email }}"><svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1" y="3" width="14" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M1.5 4.5 8 9l6.5-4.5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>Email</a></li>
        <li><a href="https://github.com/{{ site.github_username }}"><svg viewBox="0 0 16 16" aria-hidden="true"><path fill-rule="evenodd" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>GitHub</a></li>
        <li><a href="https://www.linkedin.com/in/{{ site.linkedin_username }}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13.63 0H2.36C1.06 0 0 1.06 0 2.36v11.28C0 14.94 1.06 16 2.36 16h11.28c1.3 0 2.36-1.06 2.36-2.36V2.36C16 1.06 14.94 0 13.63 0zM4.78 13.63H2.46V6.18h2.33v7.45zM3.62 5.19c-.75 0-1.35-.61-1.35-1.35 0-.75.61-1.35 1.35-1.35.75 0 1.35.61 1.35 1.35 0 .75-.61 1.35-1.35 1.35zm10.01 8.44h-2.33V9.98c0-.87-.02-1.98-1.21-1.98-1.21 0-1.39.94-1.39 1.92v3.72H6.38V6.18h2.24v1.02h.03c.31-.59 1.07-1.21 2.21-1.21 2.36 0 2.8 1.56 2.8 3.58v4.07z"/></svg>LinkedIn</a></li>
        <li><a href="{{ site.letterboxd_url }}"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="3" cy="8" r="2.6" fill="#ff8000"/><circle cx="8" cy="8" r="2.6" fill="#00e054"/><circle cx="13" cy="8" r="2.6" fill="#40bcf4"/></svg>Letterboxd</a></li>
      </ul>
    </div>
  </div>

  <p class="home-bio">I'm a PhD student in Electrical and Computer Engineering at UC San Diego, advised by Prof. Nuria González-Prelcic. I'm broadly interested in generalization and efficiency in machine learning. Before UCSD, I received my B.Sc. from the University of Tehran.</p>

  {% if site.posts.size > 0 %}
  <h2 class="home-heading">Recent posts</h2>
  <ul class="post-list">
    {% for post in site.posts limit:3 %}
    <li><span class="post-date">{{ post.date | date: "%b %-d, %Y" }}</span> <a href="{{ post.url | relative_url }}">{{ post.title }}</a></li>
    {% endfor %}
  </ul>
  <p><a href="{{ '/blog/' | relative_url }}">All posts →</a></p>
  {% endif %}
</div>
