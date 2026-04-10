<script>
  // --- SYSTEM CONSTANTS ---
  const ROLES = { USER: "user", ADMIN: "admin" };

  // --- STATE MANAGEMENT ---
  let username = $state("");
  let password = $state("");
  let role = $state("user");
  let isLoginMode = $state(true);
  let currentUser = $state(JSON.parse(localStorage.getItem("user")) || null);
  let feedback = $state({ message: "", ok: false });

  let ideas = $state([]);
  let pendingIdeas = $state([]);
  let newIdeaContent = $state("");
  let isAnonymous = $state(false); // Anonymous posting state
  let commentTexts = $state({}); // Draft comments for each idea
  let ideaComments = $state({}); // Loaded comments for each idea

  $effect(() => {
    if (currentUser) {
      fetchApprovedIdeas();
      if (currentUser.role === ROLES.ADMIN) fetchPendingIdeas();
    }
  });

  // --- LOGIC FUNCTIONS ---
  async function handleAuth(event) {
    event.preventDefault();
    const endpoint = isLoginMode ? "/api/login" : "/api/register";
    const payload = isLoginMode
      ? { username, password }
      : { username, password, role };
    try {
      const res = await fetch(`http://10.0.0.2:8000${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const result = await res.json();
      if (res.ok) {
        if (isLoginMode) {
          localStorage.setItem("user", JSON.stringify(result.user));
          currentUser = result.user;
          feedback = { message: "Access Granted", ok: true };
        } else {
          feedback = { message: "Account Created. Sign In.", ok: true };
          isLoginMode = true;
        }
      } else feedback = { message: result.message, ok: false };
    } catch {
      feedback = { message: "Server Down", ok: false };
    }
  }

  async function logout() {
    await fetch("http://10.0.0.2:8000/api/logout", {
      method: "POST",
      credentials: "include",
    });
    localStorage.clear();
    currentUser = null;
    ideas = [];
    pendingIdeas = [];
  }

  async function fetchApprovedIdeas() {
    const res = await fetch("http://10.0.0.2:8000/api/ideas", {
      credentials: "include",
    });
    if (res.ok) ideas = await res.json();
  }

  async function fetchPendingIdeas() {
    const res = await fetch("http://10.0.0.2:8000/api/admin/pending", {
      credentials: "include",
    });
    if (res.ok) pendingIdeas = await res.json();
  }

  async function submitIdea() {
    if (!newIdeaContent.trim()) return;
    const res = await fetch("http://10.0.0.2:8000/api/ideas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        content: newIdeaContent,
        is_anonymous: isAnonymous,
      }),
    });
    if (res.ok) {
      newIdeaContent = "";
      isAnonymous = false;
      alert("Transmission queued for moderation.");
    }
  }

  async function toggleLike(id) {
    const res = await fetch(`http://10.0.0.2:8000/api/ideas/like/${id}`, {
      method: "POST",
      credentials: "include",
    });
    if (res.ok) fetchApprovedIdeas();
  }

  async function toggleDislike(id) {
    const res = await fetch(`http://10.0.0.2:8000/api/ideas/dislike/${id}`, {
      method: "POST",
      credentials: "include",
    });
    if (res.ok) fetchApprovedIdeas();
  }

  async function fetchComments(ideaId) {
    const res = await fetch(`http://10.0.0.2:8000/api/comments/${ideaId}`, {
      credentials: "include",
    });
    if (res.ok) ideaComments[ideaId] = await res.json();
  }

  async function submitComment(ideaId) {
    const content = commentTexts[ideaId];
    if (!content?.trim()) return;
    const res = await fetch(`http://10.0.0.2:8000/api/comments/${ideaId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ content }),
    });
    if (res.ok) {
      commentTexts[ideaId] = "";
      fetchComments(ideaId);
    }
  }

  async function approveIdea(id) {
    const res = await fetch(`http://10.0.0.2:8000/api/admin/approve/${id}`, {
      method: "PATCH",
      credentials: "include",
    });
    if (res.ok) {
      fetchPendingIdeas();
      fetchApprovedIdeas();
    }
  }
</script>

<main class="min-h-screen bg-neutral-950 text-neutral-200 font-sans p-6">
  {#if currentUser}
    <nav
      class="max-w-6xl mx-auto flex justify-between items-center mb-8 border-b border-neutral-800 pb-4"
    >
      <h1
        class="text-xl font-black italic text-blue-500 uppercase tracking-tighter"
      >
        Enterprise OS
      </h1>
      <div class="flex items-center gap-4">
        <span class="text-[10px] font-bold text-neutral-500 uppercase"
          >Node: {currentUser.username} ({currentUser.role})</span
        >
        <button
          onclick={logout}
          class="text-[10px] font-black text-rose-500 uppercase underline"
          >Terminate</button
        >
      </div>
    </nav>

    <div class="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8">
      <aside class="lg:col-span-4 space-y-6">
        <div class="bg-neutral-900 border border-neutral-800 p-6 rounded-3xl">
          <h2 class="text-xs font-black text-blue-500 uppercase mb-4">
            Broadcast
          </h2>
          <textarea
            bind:value={newIdeaContent}
            class="w-full bg-neutral-800 rounded-2xl p-4 text-sm h-32 outline-none mb-4"
          ></textarea>

          <label class="flex items-center gap-2 cursor-pointer mb-4">
            <input
              type="checkbox"
              bind:checked={isAnonymous}
              class="rounded border-neutral-700 bg-neutral-800 text-blue-600"
            />
            <span class="text-[10px] font-black text-neutral-500 uppercase"
              >Post Anonymously</span
            >
          </label>

          <button
            onclick={submitIdea}
            class="w-full bg-blue-600 py-4 rounded-2xl font-black text-xs uppercase shadow-lg shadow-blue-900/20"
            >Submit Idea</button
          >
        </div>

        {#if currentUser.role === ROLES.ADMIN && pendingIdeas.length > 0}
          <div
            class="bg-amber-500/5 border border-amber-500/20 p-6 rounded-3xl space-y-4"
          >
            <h2 class="text-xs font-black text-amber-500 uppercase">
              Moderation ({pendingIdeas.length})
            </h2>
            {#each pendingIdeas as p}
              <div
                class="bg-neutral-900 p-4 rounded-xl border border-neutral-800 flex justify-between items-center"
              >
                <p class="text-[10px] text-neutral-400">
                  "{p.content.slice(0, 30)}..."
                </p>
                <button
                  onclick={() => approveIdea(p.id)}
                  class="text-[10px] text-amber-500 font-bold">Approve ✓</button
                >
              </div>
            {/each}
          </div>
        {/if}
      </aside>

      <section class="lg:col-span-8 space-y-6">
        {#each ideas as idea}
          <article
            class="bg-neutral-900 border border-neutral-800 p-8 rounded-[2.5rem] shadow-2xl"
          >
            <header class="flex justify-between items-center mb-6">
              <span class="text-sm font-black text-blue-400"
                >@{idea.author_name}</span
              >
              <span class="text-[10px] text-neutral-600 font-bold uppercase"
                >{new Date(idea.created_at).toLocaleDateString()}</span
              >
            </header>
            <p class="text-neutral-100 text-lg mb-8">{idea.content}</p>

            <footer
              class="flex flex-col gap-6 pt-6 border-t border-neutral-800"
            >
              <div class="flex items-center gap-6">
                <button
                  onclick={() => toggleLike(idea.id)}
                  class="flex items-center gap-2 group"
                >
                  <span class="text-xl">{idea.is_liked ? "❤️" : "🤍"}</span>
                  <span class="text-xs font-black"
                    >{idea.like_count}
                    {Number(idea.like_count) === 1 ? "Like" : "Likes"}</span
                  >
                </button>
                <button
                  onclick={() => toggleDislike(idea.id)}
                  class="flex items-center gap-2 group"
                >
                  <div
                    class="w-10 h-10 rounded-full flex items-center justify-center transition-colors {idea.is_disliked
                      ? 'bg-amber-500/10 text-amber-500'
                      : 'bg-neutral-800 text-neutral-500'}"
                  >
                    <span class="text-xl">👎</span>
                  </div>
                  <span class="text-xs font-black">
                    {idea.dislike_count}
                    {Number(idea.dislike_count) === 1 ? "Dislike" : "Dislikes"}
                  </span>
                </button>
              </div>

              <div
                class="space-y-4 bg-neutral-950/50 p-6 rounded-2xl border border-neutral-800/50"
              >
                <div class="flex gap-2">
                  <input
                    bind:value={commentTexts[idea.id]}
                    placeholder="Write a comment..."
                    class="flex-1 bg-neutral-800 rounded-xl p-3 text-xs outline-none"
                  />
                  <button
                    onclick={() => submitComment(idea.id)}
                    class="bg-blue-600 px-4 rounded-xl text-[10px] font-black"
                    >SEND</button
                  >
                </div>
                <button
                  onclick={() => fetchComments(idea.id)}
                  class="text-[10px] text-neutral-500 hover:text-blue-400 font-bold uppercase tracking-widest transition-colors"
                  >Load Discussions</button
                >
                {#if ideaComments[idea.id]}
                  <div class="space-y-2 max-h-40 overflow-y-auto pr-2">
                    {#each ideaComments[idea.id] as c}
                      <div
                        class="text-[11px] bg-neutral-900/50 p-3 rounded-lg border border-neutral-800"
                      >
                        <span class="font-bold text-blue-500"
                          >@{c.author_name}:</span
                        >
                        {c.content}
                      </div>
                    {/each}
                  </div>
                {/if}
              </div>
            </footer>
          </article>
        {/each}
      </section>
    </div>
  {:else}
    <div
      class="max-w-md mx-auto mt-20 bg-neutral-900 border border-neutral-800 p-8 rounded-[2.5rem] shadow-2xl"
    >
      <h2
        class="text-xl font-black text-center mb-8 uppercase tracking-widest text-blue-500"
      >
        {isLoginMode ? "Initialize Session" : "Create Identity"}
      </h2>

      <form onsubmit={handleAuth} class="space-y-6">
        <input
          bind:value={username}
          placeholder="Identity"
          required
          class="w-full bg-neutral-800 rounded-2xl p-4 text-sm outline-none"
        />
        <input
          bind:value={password}
          type="password"
          placeholder="Access Code"
          required
          class="w-full bg-neutral-800 rounded-2xl p-4 text-sm outline-none"
        />

        {#if !isLoginMode}
          <select
            id="role-select"
            bind:value={role}
            class="w-full bg-neutral-800 rounded-2xl p-4 text-sm outline-none text-neutral-400"
          >
            <option value="user">Standard User</option>
            <option value="admin">System Administrator</option>
          </select>
        {/if}

        <button
          type="submit"
          class="w-full bg-blue-600 py-4 rounded-2xl font-black text-xs uppercase shadow-lg shadow-blue-900/20"
        >
          {isLoginMode ? "Sign In" : "Register"}
        </button>
      </form>

      <button
        onclick={() => (isLoginMode = !isLoginMode)}
        class="w-full mt-6 text-[10px] font-black text-neutral-500 uppercase tracking-widest hover:text-neutral-300 transition-colors"
      >
        {isLoginMode ? "Switch to Registration" : "Return to Login"}
      </button>

      {#if feedback.message}
        <p
          class="mt-6 text-center text-[10px] font-bold uppercase {feedback.ok
            ? 'text-emerald-500'
            : 'text-rose-500'}"
        >
          {feedback.message}
        </p>
      {/if}
    </div>
  {/if}
</main>
