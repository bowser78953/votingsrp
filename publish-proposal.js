(function () {
  const repository = "https://api.github.com/repos/bowser78953/votingsrp";

  async function proposeUpdate(token, content) {
    const headers = {
      Authorization: "Bearer " + token,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json"
    };
    const request = async (path, options, action) => {
      const response = await fetch(repository + path, { ...options, headers });
      if (!response.ok) throw new Error(action + " failed (HTTP " + response.status + "). Check your token and repository permissions.");
      return response.json();
    };

    const main = await request("/git/ref/heads/main", {}, "Reading main");
    const current = await request("/contents/data.js?ref=" + encodeURIComponent(main.object.sha), {}, "Reading data.js");
    const branch = "admin-update-" + crypto.randomUUID();
    await request("/git/refs", {
      method: "POST",
      body: JSON.stringify({ ref: "refs/heads/" + branch, sha: main.object.sha })
    }, "Creating a proposal branch");

    try {
      const bytes = new TextEncoder().encode(content);
      let binary = "";
      bytes.forEach(byte => { binary += String.fromCharCode(byte); });
      await request("/contents/data.js", {
        method: "PUT",
        body: JSON.stringify({
          message: "Update data.js from admin panel",
          content: btoa(binary),
          sha: current.sha,
          branch
        })
      }, "Saving the proposed changes");
      const pull = await request("/pulls", {
        method: "POST",
        body: JSON.stringify({
          title: "Update site settings from admin panel",
          head: branch,
          base: "main",
          body: "Review these site settings before merging."
        })
      }, "Creating the pull request");
      if (!Number.isSafeInteger(pull.number) || pull.number < 1) {
        throw new Error("GitHub did not return a valid pull request number.");
      }
      return "https://github.com/bowser78953/votingsrp/pull/" + pull.number;
    } catch (error) {
      throw new Error(error.message + " The proposal branch is " + branch + "; check GitHub before retrying.");
    }
  }

  window.proposeSiteUpdate = proposeUpdate;
})();
