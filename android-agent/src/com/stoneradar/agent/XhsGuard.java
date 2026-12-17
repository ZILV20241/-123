package com.stoneradar.agent;

import com.stoneradar.agent.StoneAccessibilityService.Node;
import java.util.List;
import java.util.regex.Pattern;

/** Conservative guards for the Android reader. No screen-coordinate fallback. */
final class XhsGuard {
    static final String PACKAGE = "com.xingin.xhs";
    private static final Pattern COMMERCE = Pattern.compile(
        "店铺|店播|旗舰店|专营店|专卖店|官方店|进店|逛店|进入店|看店|去购买|立即买|立即购买|购买商品|加购|购物车|商品详情|商品链接|商品橱窗|商品卡|同款商品|去下单|领券|优惠券|券后|到手价|已售|月售|人付款|人已买|包邮|销量|直播中|带货|广告|推广|[¥￥]\\s*\\d|^商品$|^商城$");
    private static final Pattern COMMERCE_ID = Pattern.compile(
        "(?i)(?:^|[/_.:-])(?:goods|shop|store|mall|product|sku|cart|trade|buy|order|commodity)(?:$|[/_.:-])");
    private static final Pattern PURCHASE = Pattern.compile(
        "^(?:立即购买|加入购物车|确认订单|提交订单|立即下单|去结算|立即支付|确认支付|商品详情|店铺首页|店内搜索|店铺详情|全部宝贝|全部商品|进店逛逛|搜索店铺商品|选择规格|收货地址)(?:[，, ]按钮)?$");
    private static final Pattern VIDEO = Pattern.compile("^(?:\\d{1,2}:)?\\d{1,2}:[0-5]\\d$|视频笔记|播放视频|视频时长|暂停播放|视频播放器|全屏观看");
    private static final Pattern SOCIAL = Pattern.compile("^(?:赞|点赞|收藏|评论|分享|喜欢)(?:[，, ]*(?:按钮|[0-9.,万+]+))*$");
    private static final Pattern DATE = Pattern.compile("^(?:今天|昨天|刚刚|\\d+(?:秒|分钟|小时|天)前|(?:20\\d{2}[-./年])?\\d{1,2}[-./月]\\d{1,2}日?)$");

    static boolean noteLink(String value) {
        try {
            java.net.URI u=new java.net.URI(value);
            String host=u.getHost(), path=u.getPath();
            if(!"https".equals(u.getScheme()) || u.getUserInfo()!=null || u.getPort()!=-1 || path==null)return false;
            if ("xhslink.com".equals(host))return path.matches("/(?:[a-zA-Z]/)?[a-zA-Z0-9_-]+/?") &&
                    !path.matches("(?i)/(?:shop|goods|product|store|mall)/?");
            return ("www.xiaohongshu.com".equals(host)||"xiaohongshu.com".equals(host))
                    && path.matches("/(?:explore|discovery/item)/[a-zA-Z0-9_-]+/?");
        }catch(java.net.URISyntaxException bad){return false;}
    }

    static boolean label(Node n,String exact) {
        return exact.equals(n.text.trim()) || exact.equals(n.desc.trim()) || (exact+"，按钮").equals(n.desc.trim());
    }

    static boolean shop(List<Node> nodes) {
        for (Node n:nodes) {
            if (PURCHASE.matcher(n.text.trim()).matches() || PURCHASE.matcher(n.desc.trim()).matches()) return true;
            if (n.selected && (label(n,"商品") || label(n,"店铺") || label(n,"商城") || label(n,"购物"))) return true;
            if (n.viewId.matches("(?i).*(?:shop_home|goods_detail|product_detail|checkout|submit_order|buy_now|add_to_cart).*")) return true;
        }
        return false;
    }

    static boolean header(Node n,int height) {
        return n.top>=0 && n.bottom>n.top && n.bottom<=height*0.37;
    }

    static boolean search(List<Node> nodes,int height) {
        if (shop(nodes)) return false;
        boolean tabs=false,sort=false,search=false;
        for (Node n:nodes) {
            if (n.desc.contains("评论框") || n.text.startsWith("说点什么")) return false;
            if (!header(n,height)) continue;
            tabs |= label(n,"全部") || label(n,"笔记") || label(n,"视频") || label(n,"用户");
            sort |= label(n,"综合") || label(n,"最新") || label(n,"筛选");
            search |= label(n,"搜索") || n.cls.endsWith("EditText");
        }
        return tabs && (sort || search);
    }

    static boolean video(Node n) {
        return VIDEO.matcher(n.text).find() || VIDEO.matcher(n.desc).find()
                || n.cls.endsWith("VideoView") || n.viewId.contains("video_duration");
    }

    static boolean social(Node n) {
        return SOCIAL.matcher(n.text.trim()).matches() || SOCIAL.matcher(n.desc.trim()).matches();
    }

    static boolean detail(List<Node> nodes,int height) {
        if (shop(nodes) || search(nodes,height)) return false;
        boolean input=false, player=false, reaction=false, share=false;
        for (Node n:nodes) {
            input |= n.desc.contains("评论框") || n.text.startsWith("说点什么");
            player |= video(n);
            share |= label(n,"分享") || n.desc.matches("^分享[ ，,]*[0-9.万+]+$");
            reaction |= social(n) && !n.contains("分享");
        }
        return (input && (share || reaction)) || (player && reaction && share);
    }

    static boolean inside(Node n,Node card) {
        int x=(n.left+n.right)/2, y=(n.top+n.bottom)/2;
        return x>=card.tapLeft && x<card.tapRight && y>=card.tapTop && y<card.tapBottom;
    }

    private static boolean commerce(Node n) {
        return COMMERCE.matcher(n.text).find() || COMMERCE.matcher(n.desc).find()
                || COMMERCE_ID.matcher(n.viewId).find() || COMMERCE_ID.matcher(n.targetId).find();
    }

    static boolean target(Node n,int w,int h) {
        return n.hasTapBounds && n.visible && n.tapLeft>=0 && n.tapRight<=w && n.tapTop>=0 &&
                n.tapBottom<=h && n.tapRight>n.tapLeft && n.tapBottom>n.tapTop && inside(n,n) && !commerce(n);
    }

    static boolean noteCard(List<Node> nodes,Node card,int w,int h) {
        if (!target(card,w,h) || card.tapRight-card.tapLeft>w*0.8 || card.tapBottom-card.tapTop<120 ||
                card.tapTop<h*0.08 || card.tapBottom>h*0.97 || card.tapBottom-card.tapTop>h*0.78) return false;
        boolean evidence=false;
        for (Node n:nodes) {
            if (!inside(n,card)) continue;
            if (commerce(n)) return false;
            if (n!=card && (video(n) || social(n) || DATE.matcher(n.text).matches())) evidence=true;
            if (n.desc.contains("笔记") || n.viewId.contains("note_card")) evidence=true;
        }
        return evidence;
    }

    static boolean selected(List<Node> nodes,String name,int h) {
        for(Node n:nodes) if(n.selected && label(n,name) && header(n,h))return true;
        return false;
    }

    // Re-resolve the expected leaf and its clickable parent in a fresh window tree.
    static Node resolve(List<Node> nodes,Node expected,String action,int w,int h) {
        if (shop(nodes)) return null;
        boolean card="笔记卡片".equals(action), copy="复制链接".equals(action), share="分享".equals(action);
        if (card || "视频".equals(action) || "最新".equals(action)) {
            if(!search(nodes,h)) return null;
        } else if (share) {
            if(!detail(nodes,h)) return null;
        } else if(copy) {
            boolean sheet=false;
            for(Node n:nodes) if(label(n,"取消") || label(n,"分享至") || label(n,"分享到") || label(n,"微信好友")) sheet=true;
            if(!sheet)return null;
        } else return null;
        Node match=null;
        for(Node n:nodes){
            if (!target(n,w,h)) continue;
            if(card) {
                if(expected==null || !n.text.equals(expected.text) || !n.desc.equals(expected.desc) ||
                        n.tapLeft!=expected.tapLeft || n.tapRight!=expected.tapRight ||
                        n.tapBottom!=expected.tapBottom || n.tapTop!=expected.tapTop ||
                        !n.targetId.equals(expected.targetId) || !noteCard(nodes,n,w,h)) continue;
            } else {
                if(!label(n,action) && !(share && n.desc.matches("^分享[ ，,]*[0-9.万+]+$")))continue;
                if(n.tapBottom-n.tapTop>h*0.2 || n.tapRight-n.tapLeft>w*0.55)continue;
                if(!copy && !share && !header(n,h))continue;
                for(Node sibling:nodes) if(inside(sibling,n) && commerce(sibling))return null;
            }
            if(match!=null)return null;
            match=n;
        }
        return match;
    }
}
