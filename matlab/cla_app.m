function cla_app(where)
%CLA_APP  Open Crago's CLA in your web browser.
%   CLA_APP opens this copy (ui/crago-cla.html), which works offline and is as current as your last update.
%   CLA_APP("web") opens the web version on GitHub Pages.
%
%   See also CLA_UPDATE.

arguments
    where (1,1) string {mustBeMember(where, ["local", "web"])} = "local"
end
if where == "web"
    url = "https://joscrago.github.io/Composite-Project/";
else
    f = replace(fullfile(cla_root(), "ui", "crago-cla.html"), "\", "/");
    if ~startsWith(f, "/")
        f = "/" + f;                           % Windows: file:///C:/...
    end
    url = "file://" + replace(f, " ", "%20");
end
web(url, "-browser");
end
