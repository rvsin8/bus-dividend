#include <algorithm>
#include <array>
#include <cmath>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <map>
#include <sstream>
#include <stdexcept>
#include <string>
#include <vector>

namespace fs = std::filesystem;
struct Total {
    double miles{}, hours{};
    int count{};
    unsigned strata{};
    double mph() const { return hours > 0 ? miles / hours : 0; }
    void add(const Total& x) { miles += x.miles; hours += x.hours; count += x.count; strata |= x.strata; }
};
constexpr unsigned peak = 1, off = 2;
struct Row { std::string month, day, period; Total total; };
struct Choice { std::string key, label; };
const std::array days{Choice{"1","Weekday"}, Choice{"2","Weekend"}};
const std::array periods{Choice{"all","All"}, Choice{"peak","Peak"}, Choice{"off","Off-peak"}};
const std::array baselines{Choice{"near","Spring before launch"}, Choice{"year","Same months, previous year"}};
const std::array after{"2024-09","2024-10","2024-11"};
const std::array near{"2024-03","2024-04","2024-05"};
const std::array matched{"2023-09","2023-10","2023-11"};

std::string decimal(double n, bool sign=false) {
    std::ostringstream s;
    if (sign) s << std::showpos;
    s << std::fixed << std::setprecision(2) << n;
    return s.str();
}
std::string file(const Choice& d,const Choice& p,const Choice& b) {
    if (d.key=="1" && p.key=="all" && b.key=="near") return "index.html";
    return d.key + "-" + p.key + "-" + b.key + ".html";
}
std::string monthName(const std::string& k) {
    static const std::array names{"Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"};
    return std::string(names.at(std::stoi(k.substr(5)) - 1)) + " " + k.substr(0,4);
}
std::vector<Row> load(const fs::path& path) {
    std::ifstream stream(path);
    if (!stream) throw std::runtime_error("cannot open projected rows");
    std::vector<Row> rows;
    std::string line;
    while (std::getline(stream,line)) {
        std::istringstream in(line);
        Row r;
        if (!(in >> r.month >> r.day >> r.period >> r.total.miles >> r.total.hours)
            || std::string{} != [&in] {std::string extra; in >> extra; return extra;}()
            || !std::isfinite(r.total.miles) || !std::isfinite(r.total.hours) || r.total.miles<0 || r.total.hours<=0)
            throw std::runtime_error("invalid projected row");
        if (r.period=="peak") r.total.strata=peak;
        else if (r.period=="off") r.total.strata=off;
        else throw std::runtime_error("invalid projected period");
        r.total.count = 1;
        rows.push_back(r);
    }
    if (rows.empty()) throw std::runtime_error("no M15 SBS rows");
    return rows;
}
std::string render(const std::vector<Row>& rows, const Choice& day, const Choice& period, const Choice& baseline) {
    const auto& before = baseline.key=="near" ? near : matched;
    std::map<std::string,Total> buckets;
    for (const auto& r:rows) {
        if (r.day==day.key && (period.key=="all" || r.period==period.key)) buckets[r.month].add(r.total);
    }
    const unsigned required=period.key=="all" ? peak|off : period.key=="peak" ? peak : off;
    const auto complete=[required](const Total& t){return (t.strata & required)==required;};
    const auto missing=[required](const Total& t) {
        const unsigned absent=required & ~t.strata;
        if (absent==(peak|off)) return "peak and off-peak";
        return absent==peak ? "peak" : "off-peak";
    };
    std::vector<std::string> gaps;
    Total pre, post;
    double scale=10;
    for (auto i=0u;i<after.size();++i) {
        const auto b=buckets[before[i]], a=buckets[after[i]];
        if (!complete(b)) gaps.push_back(monthName(before[i]) + " (" + missing(b) + ")");
        if (!complete(a)) gaps.push_back(monthName(after[i]) + " (" + missing(a) + ")");
        pre.add(b); post.add(a);
        scale=std::max({scale,complete(b)?b.mph():0.,complete(a)?a.mph():0.});
    }
    std::ostringstream h;
    auto group = [&](const char* name,const auto& opts,const Choice& current,const auto& link) {
        h << "<fieldset><legend>"<<name<<"</legend><div class=\"choices\">";
        for(const Choice& option:opts) {
            h << "<a href=\""<<link(option)<<"\"";
            if(option.key==current.key) h<<" aria-current=\"page\"";
            h<<">"<<option.label<<"</a>";
        }
        h<<"</div></fieldset>";
    };
    h<<"<nav aria-label=\"Comparison settings\" class=\"controls\">";
    group("Service day",days,day,[&](const Choice& c){return file(c,period,baseline);});
    group("Time stratum",periods,period,[&](const Choice& c){return file(day,c,baseline);});
    group("Baseline window",baselines,baseline,[&](const Choice& c){return file(day,period,c);});
    h<<"</nav><div class=\"columns\"><section id=\"evidence\" aria-labelledby=\"evidence-title\" tabindex=\"-1\">"
      <<"<h2 id=\"evidence-title\">Monthly evidence</h2><p>"<<day.label<<" · "<<period.label<<". "
      <<(baseline.key=="near"?"Rows align by window position, not calendar month.":"Rows align by calendar month, one year apart.")<<"</p>";
    const auto measure=[&](const Total& t) -> std::string {
        if (!t.count) return "No row";
        if (!complete(t)) return std::string("Missing ") + missing(t);
        return decimal(t.mph()) + " mph";
    };
    for(auto i=0u;i<after.size();++i) {
        const auto b=buckets[before[i]],a=buckets[after[i]];
        h<<"<div class=\"runline\"><div class=\"runhead\"><span>○ "<<monthName(before[i])<<" · "<<measure(b)
         <<"</span><span>◆ "<<monthName(after[i])<<" · "<<measure(a)<<"</span></div><div class=\"track\" aria-hidden=\"true\">";
        if(complete(b)) h<<"<span class=\"dot\" style=\"--x:"<<decimal(100*b.mph()/scale)<<"%\"></span>";
        if(complete(a)) h<<"<span class=\"dot after\" style=\"--x:"<<decimal(100*a.mph()/scale)<<"%\"></span>";
        h<<"</div></div>";
    }
    h<<"<div class=\"scale\" aria-hidden=\"true\"><span>0 mph</span><span>"<<decimal(scale)<<" mph</span></div>"
      <<"<details><summary>Inspect miles, operating hours, and source-row counts</summary><div class=\"table-wrap\"><table>"
      <<"<caption>Inputs for the selected windows</caption><thead><tr><th scope=\"col\">Month</th><th scope=\"col\">Miles</th>"
      <<"<th scope=\"col\">Hours</th><th scope=\"col\">Rows</th></tr></thead><tbody>";
    for(auto i=0u;i<after.size();++i) for(const auto k:{before[i],after[i]}) {
        const auto t=buckets[k];
        h<<"<tr><th scope=\"row\">"<<monthName(k)<<"</th><td>"<<(t.count?decimal(t.miles):"Not observed")
         <<"</td><td>"<<(t.count?decimal(t.hours):"Not observed")<<"</td><td>"<<t.count<<"</td></tr>";
    }
    h<<"</tbody></table></div><p>Window speed is total mileage divided by total operating hours, not an average "
     <<"of monthly speeds. If a selected month is missing, the change is withheld.</p></details></section>"
     <<"<aside aria-labelledby=\"readout-title\"><h2 id=\"readout-title\">What can we say?</h2><div class=\"stamp\">"
     <<"<span class=\"label\">Observed route-level change</span><strong id=\"delta\">";
    if(gaps.empty()) h<<decimal(post.mph()-pre.mph(),true)<<" mph</strong><p>"<<decimal(pre.mph())<<" mph before · "<<decimal(post.mph())<<" mph after</p>";
    else {
        h<<"Not enough data</strong><p>Missing selected time strata: ";
        for (size_t i=0;i<gaps.size();++i) {
            if (i) h<<"; ";
            h<<gaps[i];
        }
        h<<".</p>";
    }
    h<<"<p>This is a comparison, not a camera-effect estimate.</p></div><div class=\"missing\"><span class=\"label\">Missing dimension</span>"
     <<"<h3>No direction-level estimate</h3><p>The source behind these windows does not split route speeds by direction. A paired "
     <<"direction claim needs the same timepoints, direction, service day and hour in both windows. The separate street-context map "
     <<"slice cannot supply that missing pair.</p><a href=\"https://data.ny.gov/d/cudb-vcni\">MTA monthly speed source</a></div></aside></div>"
     <<"<footer>Independent C++ preview · Uses the pinned Bus Dividend snapshot · No JavaScript or live API requests</footer>";
    return h.str();
}
int main(int argc,char** argv) {
    if(argc!=4) {std::cerr<<"Usage: ledger monthly.tsv shell.html output-directory\n";return 2;}
    try {
        auto rows=load(argv[1]);
        std::ifstream src(argv[2]);
        std::string shell{std::istreambuf_iterator<char>(src),{}};
        const std::string token="<!-- EVIDENCE -->";
        const auto pos=shell.find(token);
        if(pos==std::string::npos || shell.find(token,pos+1)!=std::string::npos) throw std::runtime_error("template marker absent or duplicated");
        fs::create_directories(argv[3]);
        for(const auto& d:days) for(const auto& p:periods) for(const auto& b:baselines) {
            std::ofstream out(fs::path(argv[3])/file(d,p,b));
            out<<shell.substr(0,pos)<<render(rows,d,p,b)<<shell.substr(pos+token.size());
            if(!out) throw std::runtime_error("cannot write rendered page");
        }
    } catch (const std::exception& e) {std::cerr<<e.what()<<"\n";return 1;}
}
