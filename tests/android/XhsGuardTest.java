package com.stoneradar.agent;

import com.stoneradar.agent.StoneAccessibilityService.Node;
import java.util.ArrayList;
import java.util.List;

public class XhsGuardTest {
    private static Node node(String text,int left,int top,int right,int bottom) {
        Node n=new Node();
        n.text=text;
        n.left=n.tapLeft=left;
        n.right=n.tapRight=right;
        n.top=n.tapTop=top;
        n.bottom=n.tapBottom=bottom;
        n.visible=n.hasTapBounds=true;
        return n;
    }

    public static void main(String[] args) {
        int w=1080,h=2340;
        List<Node> page=new ArrayList<>();
        Node tab=node("视频",125,230,230,301);
        page.add(tab);
        page.add(node("综合",10,380,180,441));
        Node shopTab=node("商品",450,230,560,301);
        page.add(shopTab);
        Node title=node("石头P20漏水",25,880,450,960);
        title.tapTop=510;
        title.tapBottom=1200;
        title.tapRight=515;
        page.add(title);
        Node date=node("2小时前",90,1000,250,1040);
        page.add(date);
        assert XhsGuard.search(page,h);
        assert XhsGuard.resolve(page,null,"视频",w,h)==tab;
        assert XhsGuard.resolve(page,null,"商品",w,h)==null;
        assert XhsGuard.resolve(page,title,"笔记卡片",w,h)==title;
        assert !XhsGuard.selected(page,"视频",h);
        tab.selected=true;
        assert XhsGuard.selected(page,"视频",h);
        Node neighbour=node("已售 120",570,980,800,1040);
        page.add(neighbour);
        assert XhsGuard.noteCard(page,title,w,h);
        Node other=node("已售 500",50,960,300,990);
        page.add(other);
        assert XhsGuard.resolve(page,title,"笔记卡片",w,h)==null;
        other.text="";
        other.viewId="com.xingin.xhs:id/product_card";
        assert !XhsGuard.noteCard(page,title,w,h);
        page.remove(other);
        Node replacement=node("其他内容",25,880,450,960);
        replacement.tapTop=510; replacement.tapBottom=1200; replacement.tapRight=515;
        assert XhsGuard.resolve(page,replacement,"笔记卡片",w,h)==null;
        shopTab.selected=true;
        assert !XhsGuard.search(page,h);
        assert XhsGuard.resolve(page,title,"笔记卡片",w,h)==null;
        shopTab.selected=false;
        page.remove(date);
        assert !XhsGuard.noteCard(page,title,w,h);
        page.add(node("00:23",310,700,430,740));
        assert XhsGuard.noteCard(page,title,w,h);
        page.clear();
        page.add(node("搜索",40,80,500,180));
        assert !XhsGuard.search(page,h);
        page.clear();
        Node share=node("分享",910,1550,1010,1650);
        page.add(share);
        page.add(node("点赞 20",920,1110,1030,1220));
        assert !XhsGuard.detail(page,h);
        page.add(node("暂停播放",450,720,550,850));
        assert XhsGuard.detail(page,h);
        assert XhsGuard.resolve(page,null,"分享",w,h)==share;
        page.add(node("立即购买",450,2140,980,2240));
        assert !XhsGuard.detail(page,h);
        assert XhsGuard.resolve(page,null,"分享",w,h)==null;
        page.clear();
        Node copy=node("复制链接",240,1700,360,1820);
        page.add(copy);
        assert XhsGuard.resolve(page,null,"复制链接",w,h)==null;
        page.add(node("取消",400,2100,540,2200));
        assert XhsGuard.resolve(page,null,"复制链接",w,h)==copy;
        assert XhsGuard.noteLink("https://www.xiaohongshu.com/explore/abc123?x=1");
        assert XhsGuard.noteLink("https://xhslink.com/a/abcd");
        assert !XhsGuard.noteLink("https://www.xiaohongshu.com/goods/123");
        assert !XhsGuard.noteLink("https://shop.xiaohongshu.com/explore/abc123");
        assert !XhsGuard.noteLink("https://example.org/?xiaohongshu.com");
        System.out.println("PASS note, mixed shopping feed, stale target, store, video and share controls");
    }
}
