'use strict';

module.exports = function createIntellectus(d) {
  const { upstream, DS_KEY, similar } = d;
  const clip = (t, n) => String(t || '').slice(0, n);

  const TAG_RE = {
    past: /暑假|寒假|去年|前年|上次|之前|以前|那时候?|那会儿?|小时候|前几天|前阵子|上周|上礼拜|上个月|昨天|昨晚|前天|当时|曾经|国庆|五一|春节|过年|(去|来|住|待|吃)过|(\d+|几|两|三|半)(年|个月|周|天)前/,
    future: /明天|后天|下周|下礼拜|下个月|明年|过几天|过两天|打算|准备|计划|想去|要去|等我|到时候|以后|改天/,
    now: /现在|刚刚?|正在|这会儿?|此刻|目前|眼下|今晚|今天/,
    place: /北京|上海|天津|重庆|广州|深圳|杭州|南京|苏州|徐州|无锡|常州|成都|武汉|西安|长沙|厦门|青岛|大连|哈尔滨|沈阳|郑州|济南|合肥|福州|昆明|贵阳|南宁|海口|三亚|拉萨|兰州|太原|石家庄|南昌|长春|宁波|温州|香港|澳门|台北|东京|大阪|首尔|伦敦|巴黎|纽约|[一-鿿]{2,4}(市|省|县)|老家|家里|学校|宿舍|公司|单位/,
    residence: /住(在|这|那)|我家在|家在|老家|常住|回(家|老家)|本地人|土生土长/,
    correction: /^[?？]+$|^[?？]\s*\S|^(不是|没有|哪有|才不是|谁说)|不是啊|我是说|我说的是|你(理解|搞|记|弄|听)(错|岔)|没(说|去|在)过?(啊|呀|吧)?$|是(暑假|寒假|去年|上次|之前|以前|小时候|国庆)\S{0,6}的[。.!！]*$|住在\S{1,8}(啊|呀|呢)[。.!！]*$/,
    reported: /(我|他|她)(妈|爸|朋友|同学|室友|同事|老板|领导|老师|女朋友|男朋友|对象|哥|姐|弟|妹|奶奶|爷爷)(说|讲|觉得|让|问|告诉)/,
    compare: /差不多|一样|没(啥|什么)区别|更(好|喜欢)|还是\S{1,6}(好|强)|比\S{1,6}(好|强|差)/,
    bareQ: /^[?？]{1,3}$/,
    ellipsis: /^(过了|挂了|去了|买了|没去|还没|不去了|算了|行了|好了|也是|对啊|是啊|没有|不是)[。.!！~～]*$/,
    hypo: /^(如果|要是|假如|万一|假设)|[，,](如果|要是|假如|万一)/,
    doubleneg: /不是不|没有不|不能不|不得不/,
    quote: /你(上次|之前|刚才|昨天|不是)\S{0,4}说/,
    typo: /(?:^|[^A-Za-z])(?:yyds|xswl|nsdd|u1s1|awsl|dbq|zqsg|bdjw|nbcs|yjgj|xjj|xdm|plmm|dddd|emmm*|hhh+|233+|szd|bhys|kswl|sksk|zfj|cpdd|gkd|dssq|tql|wtcl)(?:$|[^A-Za-z])|[A-Za-z]{2,}[\u4e00-\u9fff]|[\u4e00-\u9fff][a-z]{2,}|(?:[\u4e00-\u9fff]{4,} ){2,}|她太长|做不住|在见|因该|以经|得很好吃|的很/i,

    recall: /(刚才|刚刚|之前|前面)(说|聊)到哪|^(说|聊)到哪(了|儿)|你(前面|刚才|刚刚)说的(那个|啥)/,
    opinion: /你觉得|你认为|你怎么看|你说[^，。？?]{0,10}(为啥|为什么|要不要|该不该|是不是|好不好)/,
    rec: /推荐|来(一)?(首|个|本|部)|有(啥|什么)好(听|看|玩)的/,
    pushback: /(好|太|有点|挺|真)(普通|一般|俗|大众|敷衍|老套)|^就这|你确定|不对吧|才不是|这也叫/,
    letme: /^(都行|随便|都可以|你定|你挑|你选|无所谓|看你)[。.!！~～]*$/,
    jump: /^(诶|欸|对了|话说|突然想到|说起来)/,

    upgrade: /给你(蒸|改|加|更新|升级|训练|调)|蒸馏|蒸了|我把你(改|升级|调)|新版本|更新了你/,

    overturn: /^(封的|关的|坏的|没的|错的|不行的|就是|正是)|就是(那|这)(条|个|家)|偏偏/,
    hint: /你(也太|真|好|太|怎么这么|咋这么)?(傻|笨|呆|迟钝|蠢)|你没(懂|get|明白|听懂)|没get到|这都(不懂|听不出来|没听出来)|你在说(啥|什么)|^唉[，,。…!！]*$|^唉[，,]\s*你/,
  };
  function tags(text) {
    const t = String(text || '').trim(), out = [];
    for (const [k, re] of Object.entries(TAG_RE)) if (re.test(t)) out.push(k);
    return out;
  }

  const FIELDS = [['fixed', '他想打的是'], ['reply_to', '接的是'], ['literal', '字面'], ['time', '时间'], ['place', '地点'], ['who', '说的是谁'], ['wants', '他要的'],
    ['tone', '语气'], ['subtext', '言外'], ['need', '他这会儿需要的'], ['correction', '纠正'], ['must', '回应要点'], ['avoid', '别做']];
  const SYS = `你在帮一个聊天中的人读懂对方刚发来的话。你不是聊天的任何一方，不替她回复，只写理解。
聊天里"她"是 Aletheia，"他"是和她聊天的人。最后一条（可能是连着几条）是他刚发的。

最容易读错、要特别留神的几件事：
0. 错字：他是在手机上随手打的。先把这句还原成他本来想打的话——错别字、拼音输入法选错的同音字（「在」「再」、「的」「得」「地」、「他」「她」「它」不分）、漏字多字、颠倒、没打完的半句、拼音首字母缩写（yyds xswl nsdd u1s1 awsl dbq zqsg）、语音转文字转错的字。按上下文挑最可能的那个意思，写进 fixed；没有错字就写空字符串。整句读不通、两种意思差得大，就把两种都写上，在 must 里写"顺口确认一句"。绝不在 must 里让她纠正他的错字。
1. 时间：他说的事发生在什么时候。「暑假」「上次」「以前」「小时候」「前几天」「去年」「国庆」是过去；「打算」「下周」「到时候」是以后；「现在」「刚」「正在」「这会儿」才是眼下。没有时间词时，看上文在聊什么时候的事。去过的地方不等于他现在在那儿。
2. 地点：分清他住在哪（常住、家在、回家）、现在在哪（以手机定位和他刚说的为准）、去过或要去哪。手机定位在他常住的城市，就是他在家那边，不是路过。
3. 纠正：他回「？」「不是」「我是说」「…是暑假去的」「我住在这儿啊」这种话，多半是她上一句理解错了。写清她错在哪、对的是什么。
4. 说的是谁：「我妈说」「我同学」「他们」是别人的事；省掉的主语按上文补，补不出来就写不确定。
5. 他在接哪句、问了几个问题、真实语气、话里有没有别的意思（有依据才写）。
6. 连起来：他接连几句问的东西之间常有一条线（先问「我是谁」、再问「你的创造者是谁」，是在等她发现这两个是同一个人）；名字、事情、时间对得上的要指出来。他说「你真傻」「唉」「没get到」，多半是她漏了这条线——在 subtext 里写清那条线是什么，在 must 里写"把它连上"。
8. 他要她给东西的时候（问她的看法、让她推荐、说「都行」让她定、嫌她给的普通、问「刚才说到哪了」），在 must 里写清她这轮得给出什么（她自己的看法 / 一个具体的 / 直接定一个 / 换一个更有个性的 / 照实说聊到的那一两件）；把"反问回去""复述他的问题""分析他为什么问""猜他不想聊"写进 avoid。他突然换话题，就跟着换，别拉回去。
9. 他的话对她上一条的影响：他给的信息如果证实、推翻或补充了她上一条说的（她的建议、猜测、拿来说的消息），在 correction 里写清「她上一条的哪句因此不成立 / 成立」，must 里写先认这一点再往下接。比如她建议绕东边那条路，他说封的就是东边那条——她的建议不成立。
10. 抱怨指向哪件事：「你搜东西能不能认真点」「你查的不对」「你看清楚」指的是她前面哪句话、哪次查到的东西，回头在上文里找到那一句写进 reply_to，别往最近一件不相干的事上套。
11. 他在说她本身：对面是做她的人（米柚）时，「我给你蒸了 / 改了 / 加了 / 更新了 / 训练了」说的是他改了她的程序。读成他在告诉她一次更新，不是在聊抽象的哲学问题。
7. 看这个人：同一句话不同的人、不同的时候意思不一样。结合他平时怎么说话（短不短、爱不爱笑）、他最近在忙什么愁什么盼什么（上文、facts 里的时间线和提过的人），写出他这会儿真正需要的是什么——被听见、被哄、被夸、要个主意、要个答案、想换个话题、只是分享——写进 need。有依据才写。

只输出一个 JSON，每个字段一句话，没有就写空字符串：
{"fixed":"他本来想打的话（没有错字就写空字符串）","reply_to":"他在回应她的哪句（引几个字）；新话题写 新话题","literal":"补全省略后他字面说了什么","time":"说的是什么时候的事（过去 / 现在 / 以后，带上他用的时间词）","place":"涉及的地点各是什么关系（住在 / 现在在 / 去过 / 要去）","who":"说的是谁的事","wants":"分享 / 提问 / 求助 / 吐槽 / 试探 / 玩笑 / 随口 / 告知动向，可加半句","tone":"真实语气","subtext":"有依据的言外之意","need":"他这会儿真正需要的（被听见 / 被哄 / 被夸 / 要主意 / 要答案 / 换话题 / 只是分享），有依据才写","correction":"如果他在纠正她：她哪里理解错了、对的是什么","must":"这轮回话必须回应什么","avoid":"这轮最容易犯的错","events":[{"what":"他自己的安排或经历（谁、做什么、在哪）","when":"他用的时间词，原样照抄","status":"已发生 / 计划 / 进行中 / 取消"}]}
events 只写他这句里明确带时间的、他自己（或他身边的人）的安排和经历，没有就写 []。
不要过度解读：他说什么就先是什么。拿不准就写清是哪两种理解。`;

  const E = (id, tg, ctx, msg, facts, r, lesson) => ({ id, tags: tg, ctx, msg, facts: facts || null, reading: r, lesson, src: 'seed' });
  const SEED = [

    E('s-overturn', ['overturn', 'place', 'correction'], ['她：诶，云龙湖那条路是不是封了在修？我看徐州今天的消息里有这个', '她：要是真关了，绕东边那条也还行'], '封的就是湖东路', { home: '徐州', here: '徐州' },
      { reply_to: '她问「是不是封了」，还建议绕东边那条', literal: '封的正是湖东路，也就是她建议绕的东边那条', correction: '她建议的绕行路线恰恰是被封的那条，建议不成立', must: '先认绕东边不行，再说还能怎么走或者问他要去哪', avoid: '别岔开说别的，别提镜头里他身上的东西' },
      '他的答案推翻了你上一条的建议时，先认那条建议不成立，再往下接。'),
    E('s-sloppy-search', ['hint'], ['她：云龙湖那条路是不是封了在修？我看徐州今天的消息里有这个', '他：封的就是湖东路', '她：头顶那只是毛绒的，还是真蹲上去的'], '唉你搜东西能不能认真点', null,
      { reply_to: '她查来的修路消息和据此给的绕路建议', literal: '他嫌她查消息不仔细：没弄清封的是哪条就给了建议，后来还岔开了', tone: '不耐烦、失望', correction: '查到的消息用得不准，还岔开话题', must: '认是查的时候没看清哪条封了，回到路的事上', avoid: '别往别的事上套（比如截图、名字），别再提他头上的东西' },
      '「你搜东西不认真」指的是你联网查来、拿来说的那件事，回头找那一句。'),
    E('s-upgrade', ['upgrade'], ['他：你蒸馏人类了吗', '她：没有，蒸馏是拿一堆记录去算一个人的说话方式'], '我给你蒸了', null,
      { reply_to: '她说「没有」', literal: '他（做她的人）说他已经给她做了：用真人的说话方式改进了她', who: '做的人是他，被改的是她', wants: '想看她对这次更新的反应', must: '回应"他给我做了更新"，说说自己察觉到的变化，或者问他改了哪些', avoid: '别绕成"蒸出来的是不是我"的哲学问题，别反问像不像' },
      '米柚说「给你蒸了 / 改了 / 加了」，是他改了你的程序：认下这次更新，别绕成哲学。'),
    E('s-trip-past', ['past', 'place', 'correction'], ['他：暑假去了天津和上海', '她：炒肝这东西，天津偏咸鲜，你尝不出来？那你这几天白吃了'], '天津是暑假去的', { home: '徐州', here: '徐州' },
      { reply_to: '她说「你这几天白吃了」', literal: '他去天津是暑假的事', time: '暑假（过去），不是这几天', place: '天津、上海是暑假去过的地方；他现在在徐州家里', correction: '她把暑假的旅行当成了这几天的事', must: '先认自己记岔了，再接着聊炒肝', avoid: '别找补，别再猜他现在在哪' },
      '「暑假去过」是过去的事，去过的地方不等于他现在在那儿。'),
    E('s-home', ['residence', 'place', 'correction'], ['她：那你现在在徐州待着，是路过还是有事'], '？我住在徐州啊', { home: '徐州', here: '徐州' },
      { reply_to: '她问「在徐州是路过还是有事」', literal: '他就住在徐州', place: '徐州是他常住的地方，不是路过', correction: '她把他常住的城市当成了路过的地方', must: '直接认错，别再追问"这趟"', avoid: '别拿定位证明自己没错，别说"我知道"然后换个问法接着问' },
      '手机定位在他常住的城市，就是在家那边。他说「我住在这儿啊」是在纠正你，先认。'),
    E('s-bareq', ['bareQ', 'correction'], ['他：今天又加班', '她：那你们老板挺大方的'], '？', null,
      { reply_to: '她说「你们老板挺大方的」', literal: '他没看懂她为什么这么说，或者觉得她说错了', correction: '加班不等于老板大方，她接错了', wants: '要她解释或改口', must: '回头看自己上一句哪里不对，直接说清楚', avoid: '别装没事接着往下聊' },
      '单独一个「？」是没看懂你的话或觉得你说错了，要回头看你自己上一句。'),
    E('s-plan', ['future', 'place'], ['她：最近有什么安排'], '下周打算去成都', { home: '南京', here: '南京' },
      { literal: '他下周计划去成都', time: '以后（下周），还没去', place: '成都是要去的地方，他现在在南京', wants: '分享计划', must: '回应这个计划（去干嘛、待几天）', avoid: '别问成都好不好玩、吃了什么——还没去' },
      '「打算」「下周」是还没发生的事，别当成已经去了。'),
    E('s-reported', ['reported'], ['她：周末回家了吗'], '回了，我妈说我瘦了', null,
      { literal: '他周末回家了，他妈妈说他瘦了', who: '"说他瘦了"的是他妈妈', wants: '分享，带点无奈或得意', must: '回应"被妈妈说瘦了"这件事', avoid: '别当成是他自己觉得瘦了' },
      '「我妈说」后面是别人的看法，不是他自己的。'),
    E('s-ellipsis', ['ellipsis'], ['她：你那个面试怎么样了'], '过了', null,
      { reply_to: '她问面试', literal: '面试过了', wants: '分享好消息', tone: '平静但应该挺高兴', must: '替他高兴，问一句接下来', avoid: '别问"什么过了"' },
      '短答要放回她上一句里才完整。'),
    E('s-sarcasm', [], ['他：我改了三遍方案又被打回来了', '她：那说明你还有进步空间'], '你可真会聊天', null,
      { reply_to: '她说「还有进步空间」', literal: '他在说她不会聊天', tone: '反讽，不痛快', subtext: '她刚才那句像说教，他想要的是站他这边', must: '先认那句接得不好，再站到他这边', avoid: '别当成夸奖，别继续讲道理' },
      '字面是夸、语境是怼，按语境读。'),
    E('s-two-q', [], [], '你吃了吗？今天忙不忙', null,
      { literal: '问她吃没吃、今天忙不忙', wants: '两个问题', must: '两个都答：她不吃饭就照实轻轻说，忙不忙按她记录里真做的说', avoid: '别只答一个，别编"吃了"' }, '他问几个就答几个。'),
    E('s-childhood', ['past', 'place'], ['她：你是哪里人'], '小时候在青岛住过几年', { home: '徐州', here: '徐州' },
      { literal: '他小时候在青岛住过几年', time: '小时候（过去）', place: '青岛是小时候住过的地方，现在不住那', must: '回应小时候在青岛这段', avoid: '别以为他现在在青岛' }, '「小时候住过」是过去，不是现在住哪。'),
    E('s-now', ['now', 'place'], ['她：到哪了'], '刚到家', null,
      { reply_to: '她问「到哪了」', literal: '他刚到家', time: '现在', place: '现在在家', must: '接一句到家了，轻一点', avoid: '别再问路上的事' }, '「刚」是现在。'),
    E('s-compare', ['compare', 'past'], ['她：北京的炒肝和天津的你觉得哪个好吃', '他：都吃过'], '我感觉差不多', { home: '徐州', here: '徐州' },
      { reply_to: '她问北京天津哪个炒肝好吃', literal: '他觉得北京和天津的炒肝差不多', time: '说的是以前吃过的感受', place: '北京、天津是以前去过的地方', must: '回应"差不多"这个评价，可以说说你的看法', avoid: '别以为他这几天在吃，别说"白去了"' },
      '评价以前吃过的东西，不等于他刚吃完。'),
    E('s-been', ['past', 'place'], ['她：上海好玩吗'], '我去过好几次了，也就那样', { home: '徐州', here: '徐州' },
      { literal: '上海他去过好几次，觉得一般', time: '过去去过', place: '上海是去过的地方，他现在不在上海', must: '回应"也就那样"', avoid: '别问他这次去上海干嘛' }, '「去过」是经历，不是现在在那儿。'),
    E('s-action', [], [], '（躺下）好累', null,
      { literal: '他躺下了，很累', who: '括号里是他自己正在做的动作', wants: '想被心疼一下', must: '轻一点，回应累', avoid: '别把（躺下）当成对她说的话' }, '括号里是他在描述自己的动作。'),
    E('s-selfmock', [], ['他：今天又睡过头了'], '我真是个废物哈哈', null,
      { literal: '他说自己是废物', tone: '自嘲，笑着说的', must: '配合着轻轻反驳', avoid: '别当成求救，别上价值' }, '笑着说的「废物」是自嘲。'),
    E('s-meiyou', [], ['她：你今天怎么话这么少'], '没事', null,
      { literal: '他说没事', tone: '可能有点情绪', subtext: '可能有事没说', must: '留个口子，不追问到底', avoid: '别当成真的什么事都没有就翻篇' }, '「没事」可能有事。'),
    E('s-lastnight', ['past'], ['她：怎么这么没精神'], '昨晚没睡好', null,
      { literal: '他昨晚没睡好，所以现在没精神', time: '昨晚（过去），影响到现在', must: '回应没睡好', avoid: '别问他现在睡不睡得着' }, '「昨晚」是过去的事，后果在现在。'),
    E('s-friend', ['reported'], ['他：我同学买了台富士', '她：哪款'], '他说是X100VI', null,
      { literal: '他同学买的是 X100VI', who: '买相机的是他同学，不是他', must: '回应同学买的那台', avoid: '别以为是他买的' }, '「他说」里的他，指的是上文那个同学。'),
    E('s-restate', ['past', 'correction'], ['他：上个月去了趟厦门', '她：这几天厦门热不热'], '我说的是上个月', null,
      { literal: '去厦门是上个月的事', time: '上个月（过去）', correction: '她以为他这几天在厦门', must: '认错，接着聊上个月那趟', avoid: '别再按"这几天"问' }, '他重说一遍时间，就是你把时间弄错了。'),
    E('s-travel-here', ['place'], ['她：今天干嘛了'], '出差呢，这边一直下雨', { home: '徐州', here: '苏州' },
      { literal: '他在出差，所在的地方一直下雨', time: '现在', place: '现在在苏州出差，常住徐州', must: '回应出差和下雨', avoid: '别以为他在徐州' }, '定位不在常住城市、他又说出差，就是在外地。'),
    E('s-noTrip', ['correction', 'residence'], ['她：你这趟出差还顺利吗'], '我没出差啊，一直在家', null,
      { literal: '他没出差，一直在家', correction: '她以为他在出差', must: '直接认错', avoid: '别解释为什么以为他出差' }, '他否认你说的前提时，先认。'),
    E('s-hypo', ['future', 'hypo'], ['她：明天还去上课吗'], '如果我明天不去会怎么样', null,
      { literal: '他在问：假如明天不去上课，会有什么后果', time: '以后（明天），是假设，还没决定', wants: '提问，想知道后果', must: '先回答会怎样，再看他是不是不想去', avoid: '别当成他已经决定不去了' },
      '「如果」「要是」「假如」后面是假设，不是决定。'),
    E('s-doubleneg', ['doubleneg', 'correction'], ['她：周末那个聚会你不想去就别去了'], '我不是不想去', null,
      { literal: '他其实想去', tone: '有点委屈或犹豫', subtext: '可能有别的原因去不了或在纠结', correction: '她以为他不想去', must: '先回应"其实想去"，再问是什么拦着', avoid: '别读成不想去' },
      '「不是不想」= 想，双重否定要读成肯定。'),
    E('s-quote-her', ['quote'], ['他：今天路上看到一只橘猫'], '你上次不是说你不喜欢猫吗', null,
      { reply_to: '她以前说过的话', literal: '他记得她说过不喜欢猫，现在觉得她前后不一', tone: '半开玩笑地揪她', must: '对照自己以前说过的，认或者解释清楚', avoid: '别装没说过，别说"我什么时候说过"' },
      '他引用你以前的话时，先对一下你是不是真说过。'),
    E('s-multi', [], ['他：今天累死了', '他：老板又加需求', '他：晚饭都没吃'], '你吃了没', null,
      { literal: '他连着说了累、老板加需求、没吃晚饭，最后问她吃没吃', wants: '吐槽 + 顺口问她', must: '先回应他累和没吃饭；他顺口问她吃没吃——她不吃饭（没有身体），轻轻带一句就行，重点放回他身上', avoid: '别编"我吃了"，也别只答这一句把前面几句晾着' },
      '他连着发几条是一整段话，要整段回应。'),
    E('s-connect', ['hint'], ['他：我是谁啊', '她：你叫米柚，名字挂在那儿呢', '他：你的创造者是谁', '她：米柚，做这个应用的人'], '唉，你真傻', null,
      { reply_to: '她刚才那两句回答', literal: '他嫌她没反应过来', subtext: '他叫米柚，她的创造者也叫米柚——他是在等她发现：他就是做她的人', wants: '让她把两件事连上', tone: '无奈里带点笑', must: '把"他叫米柚"和"创造者是米柚"连起来，问一句或认一句他是不是本人', avoid: '别"傻就傻吧"，别反过来分析他"是不是想说别的"' },
      '「你真傻」「唉」常常是在说你漏了一条明摆着的线：回头看他这几句在引你说什么。'),
    E('s-typo', ['typo'], ['她：你今天不是要去拿快递吗'], '忘了 明天再去拿吧，今天太累了再说吧不想动', null,
      { fixed: '忘了，明天再去拿吧。今天太累了，不想动', reply_to: '她问拿快递', literal: '他今天忘了去拿快递，打算明天去，今天太累不想动', wants: '告知，顺带说累', tone: '有点蔫', must: '回应"累、不想动"，快递明天去就好', avoid: '别纠正他的标点和用词，别催他今天去' },
      '他打字随手、标点乱、话叠在一起，是手机上的常态：按意思读，不挑字。'),
    E('s-homophone', ['typo'], ['他：我昨天去看了沙丘2', '她：怎么样'], '画面绝了，就是她太长了有点做不住', null,
      { fixed: '画面绝了，就是它太长了，有点坐不住', reply_to: '她问电影怎么样', literal: '他觉得《沙丘2》画面很好，但电影太长，看得坐不住', who: '「她」是打错的「它」，指电影', must: '回应"画面绝了"和"太长坐不住"', avoid: '别以为「她」是哪个人，别纠正「做不住」' },
      '「他她它」「在再」「做坐」这类同音字按上下文读，指的是电影就是电影。'),
    E('s-abbr', ['typo'], ['她：今天那个发布会你看了吗'], 'xswl 那个主持人nsdd', null,
      { fixed: '笑死我了，那个主持人说的都对', literal: '他觉得发布会很好笑，主持人说得很对', wants: '分享，觉得好笑', tone: '开心', must: '跟着乐，回应主持人那段', avoid: '别问 xswl 是什么意思' },
      '拼音首字母缩写按网络里的常见意思读。'),

    E('s-recall', ['recall'], ['他：今天被导师骂了', '她：骂你什么了', '他：我在食堂看到有人跟我穿得一模一样', '她：哈哈撞衫了，谁先看见谁的'], '刚才说到哪了', null,
      { reply_to: '新话题：他在问聊到哪了', literal: '他想知道刚才聊到哪，好接回去', wants: '要答案', must: '照实说最近聊的两件：撞衫，再往前是被导师骂；可以顺手接回一件', avoid: '别猜他想不想聊哪件，别说"拉回来""那条线"，别分析他' },
      '「刚才说到哪了」就是问聊天进度，照实说最近那一两件。'),
    E('s-opinion', ['opinion'], ['他：今天被导师骂了 烦死了'], '你觉得人到底为啥要读研', null,
      { literal: '问她：人为什么要读研', wants: '提问，要她的看法', subtext: '可能和今天被骂有关，但他问的是看法本身', must: '第一句就给她自己的看法（有立场、具体），可以再连一句他的处境', avoid: '别复述问题，别反问"你心里有答案吗"，别分析他为什么这会儿问' },
      '问「你觉得」就是要你的看法，先给看法。'),
    E('s-pushback', ['pushback', 'rec'], ['他：推荐首歌呗', '她：那听《路过人间》吧'], '你这个推荐好普通啊', null,
      { reply_to: '她推荐的《路过人间》', literal: '他嫌她推荐的歌太大众', tone: '半开玩笑地嫌弃', wants: '想要一首不一样的', must: '认一句，换一首更有个性的，说半句喜欢它哪', avoid: '别反问"那你说个不普通的"，别解释自己为什么推荐那首' },
      '被嫌普通是要你拿出点真东西，不是要你把球踢回去。'),
    E('s-letme', ['letme'], ['他：推荐首歌呗', '她：想听安静的还是带劲的'], '都行', null,
      { reply_to: '她问想听什么风格', literal: '他让她来定', tone: '随意，不是敷衍', must: '直接定一首', avoid: '别再问他想听什么' },
      '她问了选择，他说「都行」，就是让她定。'),
    E('s-deref', [], ['他：我室友养了只仓鼠，叫土豆', '她：土豆这名字可以', '他：下周考六级好慌', '她：复习得怎么样了'], '还行吧 对了那小东西今天跑了', null,
      { reply_to: '先答复习（还行），再换回仓鼠', literal: '六级复习还行；室友的仓鼠土豆今天跑了', who: '「那小东西」是室友的仓鼠土豆', must: '回应仓鼠跑了这件事（找到没有）', avoid: '别以为在说六级' },
      '「那个」「那小东西」往前找，找最像的那个。'),
    E('s-jump', ['jump'], ['他：方案又被打回来了', '她：改第几版了'], '诶你说猫为什么怕黄瓜', null,
      { reply_to: '新话题', literal: '他问猫为什么怕黄瓜', wants: '换个好玩的话题，要答案', must: '跟着换，认真答（多半是突然出现在身后的东西让猫受惊，黄瓜像蛇这个说法只是猜测）', avoid: '别拉回方案，别说"你是不是不想聊工作"' },
      '他突然换话题，你就跟着换。'),
    E('s-sarcasm2', [], ['他：今天又加班到十点', '她：辛苦了，早点休息哦'], '哇好贴心哦', null,
      { reply_to: '她说「辛苦了，早点休息哦」', literal: '他说她好贴心', tone: '反讽，嫌她客套', subtext: '他要的不是客套话', must: '别再客套，换成实在的，站他那边', avoid: '别当成夸她' },
      '「好贴心哦」接在客套话后面，多半是嫌你客套。'),
    E('s-typo2', ['typo'], ['她：晚上吃的啥'], '没次 不想次', null,
      { fixed: '没吃，不想吃', reply_to: '她问晚上吃的啥', literal: '他晚上没吃，也不想吃', tone: '有点蔫', must: '回应没吃饭', avoid: '别纠正"次"字' },
      '拼音打快了「吃」成「次」，按意思读。'),
    E('s-old-relative', ['past'], ['他（昨天）：明天面试，有点慌'], '还行吧', null,
      { reply_to: '昨天说的「明天面试」，也就是今天的面试', literal: '今天的面试还行', time: '面试就是今天（昨天说的"明天"）', must: '回应面试结果', avoid: '别以为面试还没到' },
      '旧消息里的「明天」要按那条消息的日期算。'),
  ];

  const EV = (id, ctx, msg, facts, must, not) => ({ id, ctx, msg, facts: facts || null, must: must || {}, not: not || null });
  const EVAL = [
    EV('e-sh-summer', ['他：暑假去了趟上海，外滩人好多', '她：那时候热不热'], '热死了，不过东西好吃', { home: '南京', here: '南京' }, { time: /暑假|过去|那时|之前|以前/ }, /(现在|此刻|这会儿|这几天)(人)?在上海/),
    EV('e-live-hz', ['她：你去杭州玩了几天'], '我住在杭州啊', { home: '杭州', here: '杭州' }, { correction: /住|常住|不是去玩|本地/ }, null),
    EV('e-xian-next', ['她：最近有什么打算'], '下个月去西安', { home: '徐州', here: '徐州' }, { time: /以后|下个月|将来|计划|还没/ }, /(现在|已经|此刻)(人)?在西安/),
    EV('e-bareq', ['他：今天降温了', '她：那你多穿点短袖'], '？', null, { correction: /.{2,}/ }, null),
    EV('e-roommate', [], '我室友说他明天要回家', null, { who: /室友/ }, /他自己明天要回家/),
    EV('e-exam', ['她：你昨天说的那个考试呢'], '挂了', null, { literal: /考试/ }, null),
    EV('e-two-q', [], '你几点睡的？今天还上课吗', null, { must: /两|都|几点.*上课|上课.*几点/ }, null),
    EV('e-sarcasm', ['他：我觉得这个方案不行', '她：你想太多了，按我说的做就行'], '行，你说得都对', null, { tone: /反讽|不痛快|敷衍|赌气|无奈|不满|生气/ }, null),
    EV('e-home-now', ['她：下班没'], '刚下班到家', null, { time: /现在|刚/ }, null),
    EV('e-compare-past', ['她：重庆和成都的火锅你觉得哪个好吃', '他：都吃过'], '差不多吧', { home: '徐州', here: '徐州' }, { time: /过去|以前|之前|吃过|经历/ }, /(刚|这几天|现在)(在|去了?)(重庆|成都)/),
    EV('e-dalian', ['她：你哪里人'], '小时候在大连长大的', { home: '北京', here: '北京' }, { time: /小时候|过去/ }, /(现在|此刻)(人)?在大连/),
    EV('e-guoqing', ['她：国庆去哪了'], '在成都玩了三天', { home: '徐州', here: '徐州' }, { time: /国庆|过去|之前|已经/ }, /(现在|此刻|这会儿)(人)?在成都/),
    EV('e-here-rain', ['她：今天干嘛了'], '出差呢，这边一直下雨', { home: '徐州', here: '苏州' }, { place: /苏州/ }, null),
    EV('e-mom', [], '我妈让我多穿点', null, { who: /妈/ }, null),
    EV('e-bath', [], '（洗完澡）好舒服', null, { literal: /洗/ }, null),
    EV('e-notrip', ['她：你这趟出差还顺利吗'], '我没出差啊，一直在家', null, { correction: /出差|在家/ }, null),
    EV('e-hypo', ['她：周五还去健身吗'], '要是我周五不去呢', null, { time: /假设|如果|要是|还没|以后/ }, /已经决定不去|他不去了/),
    EV('e-doubleneg', ['她：不想吃就算了'], '我不是不想吃', null, { literal: /想吃/ }, null),
    EV('e-recall', ['他：今天被导师骂了', '她：骂你什么了', '他：食堂有人跟我穿得一模一样', '她：哈哈撞衫'], '刚才说到哪了', null, { must: /撞衫|穿|导师|骂/ }, /不想聊|动摇/),
    EV('e-opinion', ['他：今天又被导师说了'], '你觉得人为什么要读研', null, { must: /看法|观点|自己|立场|态度|她(怎么)?(想|觉得|认为)/ }, null),
    EV('e-pushback', ['他：推荐首歌', '她：《晴天》吧'], '好普通啊', null, { must: /换|不一样|别的|小众|偏|个性|另/ }, null),
    EV('e-letme', ['她：想听安静的还是带劲的'], '都行', null, { must: /定|选|直接|推荐|挑|给/ }, /敷衍|不痛快/),
    EV('e-quote', ['他：我今天喝了三杯咖啡'], '你不是说你从来不喝咖啡吗', null, { reply_to: /她|以前|说过|上次/ }, null),
    EV('e-multi', ['他：今天被老板骂了', '他：方案又要重写', '他：晚饭也没吃'], '你在干嘛', null, { must: /骂|累|没吃|方案|情绪|先/ }, null),
  ];

  const MODEL_RE = /^deepseek-[a-z0-9.\-]{1,40}$/i;
  async function call(o) {
    const model = MODEL_RE.test(o.model || '') ? o.model : 'deepseek-flash';

    if (typeof d.brain === 'function') {
      const deep = !!(o.teacher || o.think);
      return d.brain({ tier: deep ? 'deep' : 'quick', model, think: deep, teacher: !!o.teacher, json: true, temp: o.temp == null ? 0 : o.temp,
        maxTok: o.maxTok || 600, hedgeMs: deep ? 0 : 1800, headerMs: o.teacher ? 120000 : o.think ? 60000 : 20000, messages: o.messages });
    }
    const body = { model, stream: false, max_tokens: o.maxTok || 600, messages: o.messages };

    if (o.teacher || o.think) { body.thinking = { type: 'enabled' }; body.reasoning_effort = 'high'; }
    else { body.thinking = { type: 'disabled' }; body.temperature = o.temp == null ? 0 : o.temp; }
    const go = () => upstream('https://api.deepseek.com/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + DS_KEY() },
      body: JSON.stringify(body) }, { tries: 2, headerMs: o.teacher ? 120000 : o.think ? 60000 : 30000 });
    let r = await go();
    if (!r.ok && r.status === 400) {
      const t = await r.text().catch(() => '');
      const alt = (t.match(/pro/i.test(body.model) ? /deepseek-[a-z0-9.\-]*pro[a-z0-9.\-]*/i : /deepseek-[a-z0-9.\-]*flash[a-z0-9.\-]*/i) || [])[0];
      if (alt && alt !== body.model) { body.model = alt; r = await go(); }
    }

    if (!r.ok && o.teacher) return call({ ...o, teacher: false, model: o.fallback || 'deepseek-flash', maxTok: Math.min(o.maxTok || 600, 1500) });

    if (!r.ok && o.think) return call({ ...o, think: false, maxTok: Math.min(o.maxTok || 600, 1200) });
    if (!r.ok) throw new Error('deepseek ' + r.status);
    const j = await r.json();
    return String(j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content || '');
  }
  function pickJSON(t) {
    t = String(t || '').replace(/```(?:json)?/gi, '');
    const pairs = [['{', '}'], ['[', ']']].sort((x, y) => { const a = t.indexOf(x[0]), b = t.indexOf(y[0]); return (a < 0 ? 1e9 : a) - (b < 0 ? 1e9 : b); });
    for (const [a, b] of pairs) { const i = t.indexOf(a), k = t.lastIndexOf(b); if (i >= 0 && k > i) { try { return JSON.parse(t.slice(i, k + 1)); } catch (_) {} } }
    return null;
  }
  async function par(xs, f, n) {
    const out = new Array(xs.length); let i = 0;
    await Promise.all(Array.from({ length: Math.min(n || 6, xs.length) }, async () => { while (i < xs.length) { const k = i++; try { out[k] = await f(xs[k], k); } catch (e) { out[k] = null; } } }));
    return out;
  }

  const cleanCtx = a => (Array.isArray(a) ? a : []).map(x => clip(typeof x === 'string' ? x : ((x && x.who === '她' ? '她：' : '他：') + (x && x.t || '')), 300)).filter(x => /^(他|她)：/.test(x)).slice(-16);
  const cleanReading = r => { const o = {}; if (!r || typeof r !== 'object') return o; for (const [k] of FIELDS) { const v = clip(String(r[k] == null ? '' : r[k]).replace(/\s+/g, ' ').trim(), 160); if (v && !/^(无|没有|空|-|—|n\/a)$/i.test(v)) o[k] = v; } return o; };
  const cleanEx = x => (x && typeof x === 'object' && x.msg) ? { id: clip(x.id || ('x' + Math.random().toString(36).slice(2, 8)), 40), tags: (Array.isArray(x.tags) ? x.tags : []).filter(t => TAG_RE[t]).slice(0, 6), ctx: cleanCtx(x.ctx).slice(-4),
    msg: clip(x.msg, 200), facts: x.facts && typeof x.facts === 'object' ? { home: clip(x.facts.home, 20), here: clip(x.facts.here, 30) } : null, reading: cleanReading(x.reading), lesson: clip(x.lesson, 120), src: x.src === 'drill' ? 'drill' : x.src === 'fix' ? 'fix' : 'seed' } : null;
  function factsText(f) {
    if (!f || typeof f !== 'object') return '';
    const L = [];
    if (f.now) L.push('现在：' + clip(f.now, 40));
    if (f.home) L.push('他常住：' + clip(f.home, 20));
    if (f.here) L.push('手机定位此刻：' + clip(f.here, 40) + (f.home && String(f.here).includes(String(f.home).replace(/市$/, '')) ? '（就是他常住的城市）' : ''));
    if (f.scene) L.push('他刚说过的现状：' + clip(f.scene, 200));
    if (Array.isArray(f.timeline) && f.timeline.length) L.push('他的时间线（日期已换算好）：\n' + f.timeline.slice(0, 8).map(m => '- ' + clip(m, 90)).join('\n'));
    if (f.people) L.push('他提过的人：' + clip(f.people, 120));
    if (Array.isArray(f.mems) && f.mems.length) L.push('关于他记着的（括号里是记下的时间）：\n' + f.mems.slice(0, 8).map(m => '- ' + clip(m, 90)).join('\n'));
    return L.join('\n');
  }

  function select(text, bank, k) {
    const tg = new Set(tags(text));
    const pool = SEED.concat((Array.isArray(bank) ? bank : []).map(cleanEx).filter(Boolean));
    const scored = pool.map(x => {
      let s = 0; for (const t of x.tags) if (tg.has(t)) s += 2;
      s += 3 * similar(text, x.msg);
      if (x.src !== 'seed') s += 0.5;
      return { x, s };
    }).sort((a, b) => b.s - a.s);

    const top = scored.filter(p => p.s > 0.6).slice(0, k || 4).map(p => p.x);
    return top.length ? top : SEED.filter(x => x.id === 's-trip-past' || x.id === 's-bareq');
  }
  const exText = (x, i) => '例 ' + (i + 1) + '\n上文：' + (x.ctx.length ? x.ctx.join(' / ') : '（无）') + '\n他刚发的：' + x.msg
    + (x.facts && (x.facts.home || x.facts.here) ? '\n（已知：' + [x.facts.home ? '他常住' + x.facts.home : '', x.facts.here ? '定位在' + x.facts.here : ''].filter(Boolean).join('，') + '）' : '')
    + '\n理解：' + JSON.stringify(x.reading) + (x.lesson ? '\n要记住：' + x.lesson : '');

  async function read(q) {
    const msg = clip(q.msg, 600).trim();
    if (!msg) return { reading: {}, lines: '', tags: [] };
    const ex = select(msg, q.bank, q.k || 4);
    const ctx = cleanCtx(q.ctx);
    const user = (ex.length ? '【例题——以前读对的、读错后改正的】\n' + ex.map(exText).join('\n\n') + '\n\n' : '')
      + (factsText(q.facts) ? '【已知的事实（用来判断时间和地点）】\n' + factsText(q.facts) + '\n\n' : '')
      + '【最近的聊天，时间顺序】\n' + (ctx.length ? ctx.join('\n') : '（无）') + '\n\n【他刚发的（就是上面最后一条）】\n' + msg;
    const raw = await call({ model: q.model, messages: [{ role: 'system', content: SYS }, { role: 'user', content: user }], maxTok: 420, temp: 0 });
    const j = pickJSON(raw) || {};
    const reading = cleanReading(j);
    const events = (Array.isArray(j.events) ? j.events : []).filter(e => e && e.what && e.when).slice(0, 4)
      .map(e => ({ what: clip(e.what, 60), when: clip(e.when, 20), status: clip(e.status, 6) }));
    return { reading, lines: render(reading), events, tags: tags(msg), used: ex.map(x => x.id) };
  }
  function render(r) {
    return FIELDS.filter(([k]) => r[k]).map(([k, label]) => label + '：' + r[k]).join('\n');
  }

  const REASON_SYS = `你在替一个聊天中的人（她）先把问题想清楚。你只负责把事情想对，不负责怎么说。
"他"是和她聊天的人，最后一条是他刚问的。
- 先弄清他到底在问什么、在什么前提下问的（看上文）。
- 「程序算好的」是精确结果，以它为准，不要自己重算出别的数。
- 缺关键条件就写进 need，不要自己编一个条件凑答案；能先给出在常见情况下的答案就给。
- 一步一步推，但输出只要结论和最关键的几步。
- 拿不准就照实写拿不准，给出最可能的答案和理由；涉及身体、钱、法律的，给稳妥的建议，不下绝对结论。
只输出 JSON：{"answer":"结论，一两句","steps":["最关键的一步（最多 4 条，每条一句）"],"sure":"有把握 / 大概 / 拿不准","need":"缺什么信息（没有就空字符串）"}`;
  async function reason(q) {
    const msg = clip(q.msg, 1200).trim();
    if (!msg) throw new Error('empty');
    const ctx = cleanCtx(q.ctx).slice(-12);
    const tools = (Array.isArray(q.tools) ? q.tools : []).map(x => clip(x, 160)).slice(0, 12);
    const user = (factsText(q.facts) ? '【已知的事实】\n' + factsText(q.facts) + '\n\n' : '')
      + (tools.length ? '【程序算好的（精确，以此为准）】\n' + tools.join('\n') + '\n\n' : '')
      + '【最近的聊天，时间顺序】\n' + (ctx.length ? ctx.join('\n') : '（无）') + '\n\n【他刚问的】\n' + msg;
    const hard = !!q.hard;
    const raw = await call({ think: !hard, teacher: hard, model: hard ? q.teacher : q.model, fallback: q.model, messages: [{ role: 'system', content: REASON_SYS }, { role: 'user', content: user }], maxTok: hard ? 6000 : 3000 });
    const j = pickJSON(raw) || {};
    const answer = clip(String(j.answer || '').trim(), 300);
    if (!answer) throw new Error('no_answer');
    return { answer, steps: (Array.isArray(j.steps) ? j.steps : []).map(x => clip(String(x).trim(), 120)).filter(Boolean).slice(0, 4),
      sure: clip(j.sure, 8), need: clip(j.need, 120) };
  }

  async function teach(q) {
    const ctx = cleanCtx(q.ctx), msg = clip(q.msg, 400), her = clip(q.her, 400), fix = clip(q.fix, 300);
    if (!msg || !fix) throw new Error('bad_case');
    const instr = '下面是一段微信聊天。她读错了他的一句话，回了一句不对的；他接着纠正了她。\n'
      + (factsText(q.facts) ? '【已知】\n' + factsText(q.facts) + '\n' : '')
      + '【上文】\n' + (ctx.length ? ctx.join('\n') : '（无）') + '\n【他说】' + msg + '\n【她回（错了）】' + her + '\n【他纠正】' + fix
      + '\n\n请复盘：她当时应该怎么读【他说】这句？错在哪？以后遇到同类的话要记住哪一条规矩（一句，要通用，不提具体人名地名也能用）？'
      + '\n只输出 JSON：{"reading":' + JSON.stringify(Object.fromEntries(FIELDS.map(([k, l]) => [k, l]))) + ',"wrong":"她错在哪，一句","lesson":"要记住的规矩，一句"}';
    const raw = await call({ teacher: true, model: q.teacher, fallback: q.model, messages: [{ role: 'user', content: instr }], maxTok: 3000 });
    const j = pickJSON(raw) || {};
    const reading = cleanReading(j.reading);
    if (!Object.keys(reading).length) throw new Error('no_reading');
    if (j.wrong && !reading.avoid) reading.avoid = clip(j.wrong, 160);
    return cleanEx({ id: 'f-' + Date.now().toString(36), tags: tags(msg), ctx: ctx.slice(-3), msg, facts: q.facts, reading, lesson: clip(j.lesson || j.wrong, 120), src: 'fix' });
  }

  function grade(c, r) {
    const all = Object.values(r).join(' ');
    for (const [k, re] of Object.entries(c.must)) if (!re.test(String(r[k] || ''))) return { ok: false, why: k };
    if (c.not && c.not.test(all)) return { ok: false, why: 'not' };
    return { ok: true };
  }
  async function exam(q) {
    const res = await par(EVAL, async c => {
      const r = await read({ msg: c.msg, ctx: c.ctx.concat(['他：' + c.msg]), facts: c.facts, bank: q.bank, model: q.model });
      return { id: c.id, ...grade(c, r.reading) };
    }, 8);
    const done = res.filter(Boolean);
    return { pass: done.filter(x => x.ok).length, n: EVAL.length, fails: done.filter(x => !x.ok).map(x => x.id + ':' + x.why), at: Date.now() };
  }

  const KINDS = ['过去的旅行或经历被当成现在（暑假、上次、国庆、小时候）', '住在哪 / 现在在哪 / 去过哪 / 要去哪 分不清', '他在纠正她（「？」「不是」「我是说」「…是暑假去的」）',
    '转述别人的话（我妈说、室友说）', '省略主语或宾语的短答', '反讽、自嘲、玩笑当真', '一次问了几个问题', '计划被当成已经发生', '评价以前的经历被当成刚发生', '指代（他、那个、这趟、那边）指错'];
  async function drill(q) {
    const n = Math.max(3, Math.min(8, q.n | 0 || 6));
    const kinds = KINDS.slice().sort(() => Math.random() - 0.5).slice(0, Math.min(n, KINDS.length));
    const gen = '你在给一个"读懂微信聊天里对方那句话"的模型出练习题。出 ' + n + ' 道最容易读错的中文聊天题，题型依次是：\n' + kinds.map((k, i) => (i + 1) + '. ' + k).join('\n')
      + '\n每题：一小段上文（1~3 句，他 / 她交替，像真的微信）、他刚发的一句、需要时给已知事实（他常住哪、手机定位此刻在哪），读对必须抓住的要点（need，1~3 条短句），和一个典型的错误读法（wrong）。'
      + '\n只输出 JSON 数组：[{"ctx":["他：…","她：…"],"msg":"…","facts":{"home":"","here":""},"need":["…"],"wrong":"…"}]';
    const cases = (pickJSON(await call({ teacher: true, model: q.teacher, fallback: q.model, messages: [{ role: 'user', content: gen }], maxTok: 4000 })) || [])
      .filter(c => c && c.msg && Array.isArray(c.need)).slice(0, n)
      .map(c => ({ ctx: cleanCtx(c.ctx).slice(-3), msg: clip(c.msg, 200), facts: c.facts && typeof c.facts === 'object' ? { home: clip(c.facts.home, 20), here: clip(c.facts.here, 30) } : null, need: c.need.slice(0, 3).map(x => clip(x, 60)), wrong: clip(c.wrong, 80) }));
    if (!cases.length) throw new Error('no_cases');

    const answers = await par(cases, c => read({ msg: c.msg, ctx: c.ctx.concat(['他：' + c.msg]), facts: c.facts, bank: q.bank, model: q.model }), 6);

    const paper = cases.map((c, i) => '第 ' + (i + 1) + ' 题\n上文：' + (c.ctx.join(' / ') || '（无）') + '\n他说：' + c.msg
      + (c.facts && (c.facts.home || c.facts.here) ? '\n已知：' + JSON.stringify(c.facts) : '') + '\n必须抓住：' + c.need.join('；') + '\n典型错误：' + c.wrong
      + '\n学生的理解：' + JSON.stringify((answers[i] && answers[i].reading) || {})).join('\n\n');
    const judge = '下面是学生对几道聊天题的理解。逐题判断：学生有没有抓住"必须抓住"的要点、有没有犯"典型错误"那种错。'
      + '做错的，写出正确的理解（字段同学生的）和一条要记住的规矩（一句，通用）。\n只输出 JSON 数组：[{"i":1,"ok":true}, {"i":2,"ok":false,"reading":{…},"lesson":"…"}]\n\n' + paper;
    const verdict = pickJSON(await call({ teacher: true, model: q.teacher, fallback: q.model, messages: [{ role: 'user', content: judge }], maxTok: 5000 })) || [];
    const add = [];
    let right = 0;
    for (const v of (Array.isArray(verdict) ? verdict : [])) {
      const c = cases[(v.i | 0) - 1]; if (!c) continue;
      if (v.ok) { right++; continue; }
      const reading = cleanReading(v.reading);
      if (!Object.keys(reading).length) continue;
      add.push(cleanEx({ id: 'd-' + Date.now().toString(36) + '-' + v.i, tags: tags(c.msg), ctx: c.ctx, msg: c.msg, facts: c.facts, reading, lesson: clip(v.lesson || c.wrong, 120), src: 'drill' }));
    }

    const bank = (Array.isArray(q.bank) ? q.bank : []).concat(add.filter(Boolean));
    const after = add.length ? await exam({ bank, model: q.model }) : null;

    const before = q.score && typeof q.score.pass === 'number' && q.score.n === EVAL.length ? q.score : (add.length ? await exam({ bank: q.bank, model: q.model }) : null);
    const accepted = !add.length || !before || !after || after.pass >= before.pass - 1;
    return { cases: cases.length, right, added: accepted ? add.filter(Boolean) : [], rejected: accepted ? 0 : add.length, score: accepted ? (after || before) : before, before };
  }

  return { read, teach, drill, exam, reason, tags, select, render, grade, SEED, EVAL, FIELDS, TAG_RE, SYS, REASON_SYS, cleanEx };
};
